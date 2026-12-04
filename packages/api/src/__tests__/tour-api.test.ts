import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AircraftClassId,
  RouteTopology,
  seedFromText,
  type AirportDetail,
  type AirportSummary,
  type GeneratorAirport,
} from '@xtour/core';
import type { AirportSource } from '../airport-source';
import { GenerateCandidatesInput, SaveTourInput } from '../api-inputs';
import { ProvenanceKind } from '../provenance';
import { ApiError, ApiErrorCode, TourApi } from '../tour-api';
import { TourStore } from '../tour-store';

/** A 900 m grass strip; a grid of them 0.5° apart around 49°N 30°E. */
function field(ident: string, latitude: number, longitude: number): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'UA',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 900, surface: 'grass' }],
  };
}
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 10; row += 1) {
  for (let column = 0; column < 10; column += 1) {
    pool.push(field(`G${row}${column}`, 47 + row * 0.5, 27 + column * 0.6));
  }
}
pool.push({ ...field('MIL1', 49.6, 30.1), military: true });

const source: AirportSource = {
  search: (query) =>
    pool
      .filter((airport) => airport.ident.startsWith(query))
      .map((airport) => ({ ident: airport.ident }) as AirportSummary),
  airport: (ident) =>
    ident === 'HELI' || pool.some((airport) => airport.ident === ident)
      ? ({ ident } as AirportDetail)
      : undefined,
  generatorPool: () => pool,
  ourAirportsSnapshot: () => '2026-12-04',
};

const now = new Date('2027-06-15T06:00:00.000Z');
let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe('tour API', () => {
  it('searches and cites its sources', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const result = api.searchAirports({ query: 'G5' });
    expect(result.airports).toHaveLength(10);
    expect(result.provenance.kind).toBe(ProvenanceKind.sourced);
    expect(result.provenance.sources.join(' ')).toContain('snapshot of 2026-12-04');
  });

  it('says when an airport is unknown', () => {
    const api = new TourApi({ airports: source });
    expect(() => api.getAirport({ ident: 'NONE' })).toThrow(ApiError);
  });

  it('generates with a text seed and now as the planned time', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const input = GenerateCandidatesInput.parse({
      topology: RouteTopology.radialLoop,
      departure: 'g55',
      stops: 3,
      aircraftClass: AircraftClassId.lightPiston,
      seed: 'test',
    });
    const result = api.generateCandidates(input);
    expect(result.request.seed).toBe(seedFromText('test'));
    expect(result.request.plannedAt).toBe(now.toISOString());
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.provenance.kind).toBe(ProvenanceKind.calculated);
    expect(result.provenance.method).toContain('WMM2025');
  });

  it('finds alternates by the generator’s rules: closest first, no military', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const result = api.getAlternates({
      ident: 'G55',
      aircraftClass: AircraftClassId.lightPiston,
      count: 5,
    });
    expect(result.radiusNm).toBe(50);
    expect(result.alternates).toHaveLength(5);
    const distances = result.alternates.map((alternate) => alternate.distanceNm);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(result.alternates.some((alternate) => alternate.ident === 'MIL1')).toBe(false);
    expect(result.variation).toBeGreaterThan(0);
  });

  it('refuses alternates for an unknown airport or one that is no land airport', () => {
    const api = new TourApi({ airports: source });
    const ask = (ident: string) => () =>
      api.getAlternates({ ident, aircraftClass: AircraftClassId.stol });
    expect(ask('NONE')).toThrow(expect.objectContaining({ code: ApiErrorCode.notFound }));
    expect(ask('HELI')).toThrow(expect.objectContaining({ code: ApiErrorCode.notUsable }));
  });

  it('saves the candidate the engine makes again, never one sent by the caller', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const api = new TourApi({
      airports: source,
      tours: new TourStore(directory),
      now: () => now,
    });
    const generated = api.generateCandidates(
      GenerateCandidatesInput.parse({
        topology: RouteTopology.radialLoop,
        departure: 'G55',
        stops: 3,
        aircraftClass: AircraftClassId.lightPiston,
        seed: 7,
      }),
    );
    const input = SaveTourInput.parse({ name: 'Grid loop', request: generated.request, rank: 2 });
    const saved = await api.saveTour(input);
    expect(saved.tour.candidate).toEqual(generated.candidates[1]);
    const file = JSON.parse(await readFile(saved.file, 'utf8')) as { format: string; rank: number };
    expect(file).toMatchObject({ format: 'xtour-draft', rank: 2 });
    await expect(api.saveTour({ ...input, rank: 10 })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchCandidate,
    });
  });

  it('offers no saving without a tour store', async () => {
    const api = new TourApi({ airports: source });
    await expect(
      api.saveTour({ name: 'x', rank: 1 } as Parameters<TourApi['saveTour']>[0]),
    ).rejects.toMatchObject({ code: ApiErrorCode.noTourStore });
  });
});
