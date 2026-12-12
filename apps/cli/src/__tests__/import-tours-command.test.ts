import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TourApi, TourLibrary, type AirportSource } from '@xtour/api';
import type { AirportDetail, AirportSummary, GeneratorAirport } from '@xtour/core';
import { legBooklets, parseImportToursArguments, runImportTours } from '../import-tours-command';

/** A row of grass strips 0.5° apart around 49°N 30°E: made up. */
const pool: GeneratorAirport[] = Array.from({ length: 6 }, (_, index) => ({
  ident: `G0${index}`,
  name: `Field 0${index}`,
  latitude: 49,
  longitude: 30 + index * 0.5,
  kind: 'land',
  closed: false,
  isoCountry: 'UA',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [{ lengthMeters: 900, surface: 'grass' }],
}));
const source: AirportSource = {
  search: () => [] as AirportSummary[],
  airport: (ident) =>
    pool.some((a) => a.ident === ident) ? ({ ident } as AirportDetail) : undefined,
  generatorPool: () => pool,
  ourAirportsSnapshot: () => null,
};

/** Where the pool puts a G0n field: a plan names it there. */
const longitudeOf = (ident: string): string => (30 + Number(ident.slice(1)) * 0.5).toFixed(6);
const fms = (from: string, to: string): string =>
  [
    'I',
    '1100 Version',
    'CYCLE 2612',
    `ADEP ${from}`,
    `ADES ${to}`,
    'NUMENR 2',
    `1 ${from} ADEP 300.000000 49.000000 ${longitudeOf(from)}`,
    `1 ${to} ADES 300.000000 49.000000 ${longitudeOf(to)}`,
  ].join('\n');
const meta = (title: string, category = 'tour') => ({
  source: 'example.org',
  url: `https://example.org/${encodeURIComponent(title)}`,
  title,
  author: 'Someone',
  authorUrl: 'https://example.org/someone',
  description: 'Fly the fields.',
  version: '1.0',
  aircraft: 'Cessna 172',
  category,
  license: 'Personal use only',
  retrieved: '2026-12-09',
});
/** A WebP header: enough for the cover check. */
const webp = new Uint8Array([
  ...'RIFF'.split('').map((c) => c.charCodeAt(0)),
  0,
  0,
  0,
  0,
  ...'WEBP'.split('').map((c) => c.charCodeAt(0)),
]);

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function tourFolder(root: string, name: string, files: Record<string, string>, info: object) {
  const folder = path.join(root, name);
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
    await writeFile(path.join(folder, file), text, 'utf8');
  }
  await writeFile(path.join(folder, 'meta.json'), JSON.stringify(info), 'utf8');
  return folder;
}

describe('parseImportToursArguments', () => {
  it('reads the folder and the options', () => {
    expect(
      parseImportToursArguments(['tours', '--data', 'scratch', '--only', '1, 2', '--limit', '5']),
    ).toEqual({
      folder: 'tours',
      data: 'scratch',
      only: ['1', '2'],
      limit: 5,
      msfsOnly: false,
    });
    expect(parseImportToursArguments([])).toBeUndefined();
    expect(parseImportToursArguments(['tours', '--limit', 'x'])).toBeUndefined();
    expect(parseImportToursArguments(['tours', '--data'])).toBeUndefined();
  });
});

describe('runImportTours', () => {
  it('imports each tour once, credited, with its cover; leaves out what is not a tour', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-import-'));
    const root = path.join(directory, 'downloads');
    const data = path.join(directory, 'data');
    await mkdir(data, { recursive: true });
    const loop = await tourFolder(
      root,
      '1',
      {
        'legs/01.fms': fms('G00', 'G01'),
        'legs/02.fms': fms('G01', 'G02'),
        'legs/03.fms': fms('G02', 'G03'),
        '__MACOSX/legs/._01.fms': 'junk',
      },
      meta('Field loop'),
    );
    await writeFile(path.join(loop, 'cover.webp'), webp);
    await tourFolder(root, '2', { 'a.fms': fms('G00', 'G01') }, meta('One hop'));
    await tourFolder(root, '3', { 'a.fms': fms('G00', 'G01') }, meta('PG', 'msfs-only'));
    const api = new TourApi({
      airports: source,
      tours: new TourLibrary(path.join(data, 'tours'), 'test'),
    });
    const lines: string[] = [];

    const reports = await runImportTours(api, data, { folder: root, msfsOnly: false }, (text) =>
      lines.push(text),
    );
    expect(reports.map((report) => report.folder)).toEqual(['1', '2']);
    const [first, second] = reports;
    expect(first?.imported).toHaveLength(1);
    // One hop is a tour too: a sightseeing flight.
    expect(second?.imported).toHaveLength(1);
    expect(second?.skipped).toEqual([]);

    const { tour } = await api.getTour({ id: first?.imported[0]?.id ?? '' });
    expect(tour.name).toBe('Field loop');
    expect(tour.stops.map((stop) => stop.ident)).toEqual(['G00', 'G01', 'G02', 'G03']);
    expect(tour.origin).toMatchObject({ author: 'Someone', site: 'example.org', version: '1.0' });
    expect(tour.author.name).toBe('Someone');
    expect(tour.tags).toEqual(['community']);
    expect(tour.description).toBe('Fly the fields.');
    expect(tour.cover).toMatchObject({ mediaType: 'image/webp', credit: 'Someone, example.org' });

    // A second run: nothing new.
    const again = await runImportTours(
      api,
      data,
      { folder: root, msfsOnly: false },
      () => undefined,
    );
    expect(again).toEqual([]);
    const state = JSON.parse(await readFile(path.join(data, 'community-import.json'), 'utf8'));
    expect(Object.keys(state.imported)).toEqual(['1', '2']);
    expect(lines[0]).toBe('1: 1 tour(s)\n');
  });
});

describe('legBooklets', () => {
  it('gives each leg the first unused briefing of its two airports', () => {
    const legs = [
      { from: 'G00', to: 'G01' },
      { from: 'G01', to: 'G00' },
      { from: 'G00', to: 'G01' },
      { from: 'G01', to: 'G02' },
    ];
    const briefings = [
      { from: 'g00', to: 'g01', booklet: { en: 'First', pl: 'Pierwszy' } },
      { from: 'G00', to: 'G01', booklet: { en: 'Again' } },
      { from: 'G01', to: 'G02', booklet: { en: ' ' } },
    ];
    expect(legBooklets(legs, briefings)).toEqual([
      { index: 0, booklet: { en: 'First', pl: 'Pierwszy' } },
      { index: 2, booklet: { en: 'Again' } },
    ]);
  });
});

describe('runImportTours briefings', () => {
  it("keeps the tour's and the legs' briefings from meta.json", async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-import-'));
    const root = path.join(directory, 'downloads');
    const data = path.join(directory, 'data');
    await mkdir(data, { recursive: true });
    await tourFolder(
      root,
      'ivao',
      { '01.fms': fms('G00', 'G01'), '02.fms': fms('G01', 'G02'), '03.fms': fms('G02', 'G03') },
      {
        ...meta('Division tour'),
        briefings: { pl: { title: 'Wycieczka', text: 'Lecimy.' } },
        legBriefings: [{ from: 'G01', to: 'G02', booklet: { en: 'Over the river.' } }],
      },
    );
    const api = new TourApi({
      airports: source,
      tours: new TourLibrary(path.join(data, 'tours'), 'test'),
    });
    const [report] = await runImportTours(
      api,
      data,
      { folder: root, msfsOnly: false },
      () => undefined,
    );
    const { tour } = await api.getTour({ id: report?.imported[0]?.id ?? '' });
    expect(tour.briefings).toEqual({ pl: { title: 'Wycieczka', text: 'Lecimy.' } });
    expect(tour.legs.map((leg) => leg.booklet)).toEqual([null, { en: 'Over the river.' }, null]);
  });
});
