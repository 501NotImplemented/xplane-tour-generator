import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { FlightEndReason, FlightFormat, type FlightRecord } from '@xtour/core';
import { FlightLibrary, summarizeFlight } from '../flight-library';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-flights-'));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

const flight = (id: string, startedAt: string): FlightRecord => ({
  format: FlightFormat.name,
  formatVersion: FlightFormat.version,
  id,
  startedAt,
  endedAt: startedAt,
  endReason: FlightEndReason.fullStop,
  startedAirborne: false,
  aircraft: {
    icao: '',
    tailNumber: 'UR-123',
    relativePath: 'Aircraft/An-2/An2.acf',
    maxWeightKg: 5500,
  },
  departure: { latitude: 50, longitude: 30, ident: 'UKKK', name: 'Zhuliany' },
  arrival: { latitude: 50.4, longitude: 30.5, ident: 'UKBB', name: 'Boryspil' },
  takeoffs: 1,
  touchdowns: 1,
  airborneSeconds: 900,
  distanceNm: 22.5,
  maxAltitudeFeet: 2500,
  events: [{ kind: 'pause', at: 30, seconds: 12 }],
  track: [[0, 50, 30, 500, 0, 90, 1]],
  validation: null,
  application: 'test',
});

const First = '11111111-1111-4111-8111-111111111111';
const Second = '22222222-2222-4222-8222-222222222222';

describe('FlightLibrary', () => {
  it('stores flights, lists them newest first, and reads one back', async () => {
    const library = new FlightLibrary(directory);
    await library.save(flight(First, '2027-06-15T07:00:00.000Z'));
    await library.save(flight(Second, '2027-06-16T07:00:00.000Z'));
    const listed = await library.list();
    expect(listed.map((summary) => summary.id)).toEqual([Second, First]);
    expect(listed[0]).toMatchObject({ aircraft: 'An2', departure: 'UKKK', arrival: 'UKBB' });
    expect(await library.get(First)).toEqual(flight(First, '2027-06-15T07:00:00.000Z'));
    expect(await library.get('33333333-3333-4333-8333-333333333333')).toBeUndefined();
    expect((await readdir(directory)).sort()).toEqual([
      `20270615-070000-${First}.json`,
      `20270616-070000-${Second}.json`,
    ]);
  });

  it('never replaces a flight and skips files that are not flights', async () => {
    const library = new FlightLibrary(directory);
    await library.save(flight(First, '2027-06-15T07:00:00.000Z'));
    await expect(library.save(flight(First, '2027-06-15T07:00:00.000Z'))).rejects.toThrow();
    await writeFile(path.join(directory, '20990101-000000-broken.json'), '{"format":"other"}');
    expect((await library.list()).map((summary) => summary.id)).toEqual([First]);
  });

  it('remembers the active tour', async () => {
    const library = new FlightLibrary(directory);
    expect(await library.activeTour()).toBeNull();
    await library.setActiveTour(Second);
    expect(await library.activeTour()).toBe(Second);
    expect(await library.activeTestFly()).toBe(false);
    await library.setActiveTour(Second, true);
    expect(await library.activeTestFly()).toBe(true);
    expect(await library.list()).toEqual([]);
    await library.setActiveTour(null);
    expect(await library.activeTour()).toBeNull();
  });

  it('names the aircraft by type, else by its file', () => {
    const named = flight(First, '2027-06-15T07:00:00.000Z');
    expect(summarizeFlight({ ...named, aircraft: null }).aircraft).toBeNull();
    const aircraft = { icao: 'AN2', tailNumber: '', relativePath: 'x.acf', maxWeightKg: 0 };
    expect(summarizeFlight({ ...named, aircraft }).aircraft).toBe('AN2');
  });
});
