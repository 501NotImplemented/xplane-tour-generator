import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { writePackage } from '@xtour/api';
import { AircraftClasses, AircraftClassId, type Tour } from '@xtour/core';
import { parseCatalogArguments, runCatalogCommand } from '../catalog-command';

const now = new Date('2026-12-05T10:00:00Z');
const aircraft = AircraftClasses[AircraftClassId.lightPiston];
const stop = (ident: string, latitude: number, role: string) => ({
  ident,
  name: ident,
  latitude,
  longitude: 8.6,
  elevationFeet: 300,
  isoCountry: 'DE',
  role,
  origin: 'user',
  classification: null,
});
const tour = {
  schemaVersion: 1,
  id: '00000000-0000-4000-8000-000000000042',
  version: '1.0.0',
  name: 'Sample hop',
  description: '',
  type: 'point-to-point',
  tags: [],
  favorite: false,
  author: { name: 'Pilot', source: 'user' },
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
  aircraft: { classId: aircraft.id, profile: aircraft },
  plannedAt: '2027-06-15T06:00:00.000Z',
  settings: {
    avoidHubs: true,
    allowClosed: false,
    allowMilitary: false,
    countries: [],
    legMinNm: 20,
    legMaxNm: 150,
  },
  generation: null,
  stops: [stop('EDFE', 49.96, 'departure'), stop('EDFM', 49.47, 'destination')],
  legs: [
    {
      from: 'EDFE',
      to: 'EDFM',
      distanceNm: 29.9,
      courseTrue: 190,
      courseMagnetic: 186,
      variation: 4,
      departAt: '2027-06-15T06:00:00.000Z',
      arriveAt: '2027-06-15T06:31:00.000Z',
      minutes: 31,
      alternates: [],
      waypoints: [],
      rules: null,
      booklet: null,
    },
  ],
  rules: {
    legOrder: 'in-order',
    fullStop: true,
    diversion: { allowed: true, credit: 'completed' },
    teleportDetection: true,
    flightRules: 'any',
    validity: null,
    allowedAircraft: null,
  },
  sideLoops: [],
  event: null,
  totals: { totalNm: 29.9, flightMinutes: 31, days: 1 },
  score: null,
  warnings: [],
  provenance: { application: 'test', sources: [], method: null, at: now.toISOString() },
  progress: {
    status: 'planned',
    completedLegs: [],
    legs: [],
    startedAt: null,
    completedAt: null,
  },
} as unknown as Tour;

let folder: string;
afterEach(async () => {
  if (folder) await rm(folder, { recursive: true, force: true });
});

describe('xtg catalog', () => {
  it('reads its arguments', () => {
    expect(parseCatalogArguments(['repo', '--name', 'Mine', '--check'])).toEqual({
      folder: 'repo',
      name: 'Mine',
      check: true,
    });
    expect(parseCatalogArguments([])).toBeUndefined();
    expect(parseCatalogArguments(['repo', '--what'])).toBeUndefined();
  });

  it('builds the index, then checks it against the packages', async () => {
    folder = await mkdtemp(path.join(os.tmpdir(), 'xtour-catalog-'));
    await mkdir(path.join(folder, 'tours'), { recursive: true });
    await writeFile(
      path.join(folder, 'tours', 'sample-hop.xtour'),
      writePackage(tour, { now, cycleAt: now }),
    );
    const out: string[] = [];
    const write = (text: string) => void out.push(text);
    const built = await runCatalogCommand({ folder, name: 'Test', check: false, now, write });
    expect(out.join('')).toBe('1 tours, 0 problems\n');
    expect(built).toBe(0);
    const index = JSON.parse(await readFile(path.join(folder, 'index.json'), 'utf8'));
    expect(index.name).toBe('Test');
    expect(index.tours[0].package.path).toBe('tours/sample-hop.xtour');

    const later = new Date('2026-12-06T10:00:00Z');
    expect(await runCatalogCommand({ folder, check: true, now: later, write })).toBe(0);
    await writeFile(path.join(folder, 'tours', 'broken.xtour'), 'not a zip');
    expect(await runCatalogCommand({ folder, check: true, now: later, write })).toBe(1);
    expect(out.join('')).toContain('tours/broken.xtour: bad-package');
  });
});
