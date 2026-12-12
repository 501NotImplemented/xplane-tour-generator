import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  BuiltInGrandTours,
  GreatLoopOfPoland,
  GreatLoopOfPolandGrandTours,
  type AirportDetail,
  type AirportSummary,
  type GeneratorAirport,
} from '@xtour/core';
import type { AirportSource } from '../airport-source';
import { BuiltInGrandTourTag, addBuiltInGrandTours, builtInLegPlan } from '../built-in-grand-tours';
import { GrandTourLibrary } from '../grand-tour-library';
import { TourApi } from '../tour-api';
import { TourLibrary } from '../tour-library';

/** The loop's airports where X-Plane 12 has them. */
const Fields: readonly (readonly [string, number, number])[] = [
  ['EPPR', 54.248, 18.671],
  ['EPEL', 54.141, 19.423],
  ['EPOD', 53.773, 20.415],
  ['EPKE', 54.05, 21.426],
  ['EPBK', 53.101, 23.171],
  ['EPLR', 51.222, 22.395],
  ['EPZA', 50.702, 23.204],
  ['EPML', 50.322, 21.453],
  ['EPKR', 49.678, 21.745],
  ['EPNT', 49.463, 20.05],
  ['EPZR', 49.771, 19.218],
  ['EPBA', 49.805, 19.002],
  ['EPKP', 50.087, 20.203],
  ['EPRU', 50.886, 19.202],
  ['EPKM', 50.238, 19.034],
  ['EPJG', 50.899, 15.786],
  ['EPWS', 51.206, 16.998],
  ['EPLS', 51.835, 16.522],
  ['EPZP', 51.979, 15.464],
  ['EPSD', 53.392, 14.634],
  ['EPKG', 54.2, 15.684],
  ['EPJA', 54.711, 18.644],
];

function field([ident, latitude, longitude]: readonly [string, number, number]): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'PL',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 800, surface: 'grass' }],
  };
}

function source(pool: readonly GeneratorAirport[]): AirportSource {
  return {
    search: () => [] as AirportSummary[],
    airport: (ident) =>
      pool.some((airport) => airport.ident === ident) ? ({ ident } as AirportDetail) : undefined,
    generatorPool: () => pool,
    ourAirportsSnapshot: () => '2026-12-04',
  };
}

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

async function setUp(pool: readonly GeneratorAirport[] = Fields.map(field)) {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-built-in-'));
  const tours = new TourLibrary(path.join(directory, 'tours'), 'test');
  const grandTours = new GrandTourLibrary(path.join(directory, 'grand-tours'));
  let ids = 0;
  const api = new TourApi({
    airports: source(pool),
    tours,
    grandTours,
    now: () => new Date('2027-05-01T08:00:00.000Z'),
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  });
  return { api, marker: path.join(directory, 'built-in-grand-tours.json') };
}

describe('builtInLegPlan', () => {
  it('names the airports by ident and keeps the places on the way', () => {
    const coast = GreatLoopOfPolandGrandTours.stages.at(-1)?.legs[0];
    if (coast === undefined) throw new Error('missing');
    const plan = builtInLegPlan(coast);
    expect([plan.departure.ident, plan.destination.ident]).toEqual(['EPKG', 'EPJA']);
    expect(plan.waypoints.map((point) => point.ident)).toEqual([
      'DAR',
      'UST',
      'LEB',
      'ROZEWIE',
      'JGO',
      'HEL',
    ]);
  });
});

describe('addBuiltInGrandTours', () => {
  it('saves the stages as briefed tours and joins them into authored grand tours, once', async () => {
    const { api, marker } = await setUp();
    const result = await addBuiltInGrandTours(api, marker);
    expect(result).toEqual({ added: BuiltInGrandTours.map((grand) => grand.id), failed: [] });

    const { grandTours } = await api.listGrandTours();
    const loop = grandTours.find((entry) => entry.name === GreatLoopOfPoland.name);
    expect(loop).toMatchObject({
      authored: GreatLoopOfPoland.source,
      stages: GreatLoopOfPoland.stages.length,
      legs: 22,
      stagesDone: 0,
    });
    expect(loop?.route[0]).toBe('EPPR');
    expect(loop?.route.at(-1)).toBe('EPPR');
    const local = grandTours.find((entry) => entry.name === GreatLoopOfPolandGrandTours.name);
    expect(local?.stages).toBe(5);

    const { tours } = await api.listTours({ tag: BuiltInGrandTourTag });
    expect(tours).toHaveLength(GreatLoopOfPoland.stages.length + 5);
    const coastSummary = tours.find((tour) => tour.name.endsWith('The Baltic coast'));
    if (coastSummary === undefined) throw new Error('missing');
    const { tour: coast } = await api.getTour({ id: coastSummary.id });
    expect(coast.stops.map((stop) => stop.ident)).toEqual(['EPKG', 'EPJA', 'EPPR']);
    expect(coast.legs[0]?.waypoints.map((point) => point.name)).toEqual([
      'Darłowo / Darłówko',
      'Ustka',
      'Rowy',
      'Łeba',
      'Jastrzębia Góra',
    ]);
    expect(coast.legs[0]?.booklet?.['en']).toContain('**Leg 21: Bagicz → DAR**');
    expect(coast.legs[1]?.booklet?.['en']).toContain('**Leg 27: EPJA → EPPR**');
    expect(coast.description).toContain('does not replace the AIP');

    const masuriaSummary = tours.find((tour) => tour.name === 'Masuria Grand Tour');
    if (masuriaSummary === undefined) throw new Error('missing');
    const { tour: masuria } = await api.getTour({ id: masuriaSummary.id });
    expect(masuria.stops.map((stop) => stop.ident)).toEqual(['EPKE', 'EPKE']);
    expect(masuria.legs[0]?.waypoints).toHaveLength(4);
    // A loop by its waypoints: flown the length of its way, not zero.
    expect(masuria.legs[0]?.distanceNm).toBeGreaterThan(50);

    expect(JSON.parse(await readFile(marker, 'utf8'))).toEqual({
      added: BuiltInGrandTours.map((grand) => grand.id).sort(),
    });
    expect(await addBuiltInGrandTours(api, marker)).toEqual({ added: [], failed: [] });
    expect((await api.listGrandTours()).grandTours).toHaveLength(2);
  });

  it('does not bring back a grand tour the pilot deleted', async () => {
    const { api, marker } = await setUp();
    await writeFile(marker, JSON.stringify({ added: [GreatLoopOfPoland.id] }));
    const result = await addBuiltInGrandTours(api, marker);
    expect(result.added).toEqual([GreatLoopOfPolandGrandTours.id]);
    expect((await api.listGrandTours()).grandTours.map((entry) => entry.name)).toEqual([
      GreatLoopOfPolandGrandTours.name,
    ]);
  });

  it('tries again later when an airport is missing, leaving no stage tours behind', async () => {
    const { api, marker } = await setUp(Fields.filter(([ident]) => ident !== 'EPJA').map(field));
    const result = await addBuiltInGrandTours(api, marker);
    expect(result.added).toEqual([]);
    expect(result.failed.map((entry) => entry.id)).toEqual(
      BuiltInGrandTours.map((grand) => grand.id),
    );
    expect(result.failed[0]?.reason).toContain('EPJA');
    expect((await api.listTours({ tag: BuiltInGrandTourTag })).tours).toEqual([]);
    expect((await api.listGrandTours()).grandTours).toEqual([]);
    await expect(readFile(marker, 'utf8')).rejects.toThrow();
  });
});
