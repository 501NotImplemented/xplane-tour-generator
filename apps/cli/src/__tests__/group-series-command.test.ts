import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GrandTourLibrary, TourApi, TourLibrary, type AirportSource } from '@xtour/api';
import {
  AircraftClassId,
  FlightRules,
  type AirportDetail,
  type GeneratorAirport,
  type LnmplnPlan,
  type LnmplnPoint,
} from '@xtour/core';
import { parseGroupSeriesArguments, runGroupSeries } from '../group-series-command';

/** Grass strips 0.5° apart along 50°N. */
const pool: GeneratorAirport[] = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'].map((ident, index) => ({
  ident,
  name: `Field ${ident}`,
  latitude: 50,
  longitude: 10 + index * 0.5,
  kind: 'land',
  closed: false,
  isoCountry: 'DE',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [{ lengthMeters: 900, surface: 'grass' }],
}));
const source: AirportSource = {
  search: () => [],
  airport: (ident) =>
    pool.some((airport) => airport.ident === ident) ? ({ ident } as AirportDetail) : undefined,
  generatorPool: () => pool,
  ourAirportsSnapshot: () => null,
};

const point = (ident: string): LnmplnPoint => ({
  name: null,
  ident,
  type: 'AIRPORT',
  latitude: Number.NaN,
  longitude: Number.NaN,
  altitudeFeet: null,
});
const plan = (from: string, to: string): LnmplnPlan => ({
  flightRules: FlightRules.vfr,
  cruiseFeet: null,
  departure: point(from),
  destination: point(to),
  waypoints: [],
  alternates: [],
});

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

async function library() {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-group-series-'));
  const tours = new TourLibrary(path.join(directory, 'tours'), 'test');
  const grandTours = new GrandTourLibrary(path.join(directory, 'grand-tours'));
  const api = new TourApi({ airports: source, tours, grandTours });
  const add = async (name: string, from: string, to: string) =>
    (
      await api.importPlans({
        name,
        aircraftClass: AircraftClassId.lightPiston,
        plans: [{ file: { name: `${name}.lnmpln` }, plan: plan(from, to) }],
      })
    ).tour.id;
  return { api, tours, grandTours, add, folder: path.join(directory, 'grand-tours') };
}

describe('parseGroupSeriesArguments', () => {
  it('reads the data folder, the series to skip and a dry run', () => {
    expect(
      parseGroupSeriesArguments([
        '--data',
        'x',
        '--skip',
        'Concorde',
        '--skip',
        'Elal',
        '--dry-run',
      ]),
    ).toEqual({ data: 'x', skip: ['Concorde', 'Elal'], dryRun: true });
    expect(parseGroupSeriesArguments([])).toEqual({ skip: [], dryRun: false });
    expect(parseGroupSeriesArguments(['--data'])).toBeUndefined();
    expect(parseGroupSeriesArguments(['--what', 'x'])).toBeUndefined();
  });
});

describe('runGroupSeries', () => {
  it('makes each series a grand tour flown as its parts join, once', async () => {
    const stores = await library();
    const first = await stores.add('Trip (1/3)', 'AAAA', 'BBBB');
    const second = await stores.add('Trip (2/3)', 'CCCC', 'DDDD');
    const third = await stores.add('Trip (3/3)', 'BBBB', 'CCCC');
    await stores.add('Lonely hop', 'DDDD', 'EEEE');
    const lines: string[] = [];
    const write = (text: string) => lines.push(text);

    const dry = await runGroupSeries(stores, { skip: [], dryRun: true }, write);
    expect(dry.series.map((entry) => entry.tourIds)).toEqual([[first, third, second]]);
    await expect(readdir(stores.folder)).rejects.toThrow();

    const result = await runGroupSeries(stores, { skip: [], dryRun: false }, write);
    expect(result.failed).toEqual([]);
    const { grandTours } = await stores.api.listGrandTours();
    expect(grandTours).toHaveLength(1);
    expect(grandTours[0]).toMatchObject({ name: 'Trip', stages: 3, authored: 'Trip' });
    expect(grandTours[0]?.route).toEqual(['AAAA', 'BBBB', 'CCCC', 'DDDD']);

    const again = await runGroupSeries(stores, { skip: [], dryRun: false }, write);
    expect(again.series).toEqual([]);
    expect((await stores.api.listGrandTours()).grandTours).toHaveLength(1);
    expect(lines.at(-1)).toBe('0 series made into grand tours.\n');
  });

  it('skips the series it is told to', async () => {
    const stores = await library();
    await stores.add('Concorde pack (1/2)', 'AAAA', 'BBBB');
    await stores.add('Concorde pack (2/2)', 'CCCC', 'DDDD');
    const result = await runGroupSeries(stores, { skip: ['concorde'], dryRun: false }, () => {});
    expect(result.series).toEqual([]);
  });
});
