// A tour to airports whose scenery is downloaded, from planning to installed.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AircraftClassId,
  needsInstall,
  RouteTopology,
  WarningCode,
  type AirportDetail,
  type GeneratorAirport,
} from '@xtour/core';
import type { AirportSource } from '../airport-source';
import { GenerateCandidatesInput } from '../api-inputs';
import { TourApi } from '../tour-api';
import { TourLibrary } from '../tour-library';

let directory: string | undefined;
afterEach(async () => {
  if (directory !== undefined) await rm(directory, { recursive: true, force: true });
});

const waiting = { sceneryFolder: true, notInXPlane: true } as const;
/** Grass strips 0.5° apart; all but the base only in a scenery folder. */
const pool: GeneratorAirport[] = Array.from({ length: 49 }, (_, n) => ({
  ident: `G${n}`,
  name: `Field ${n}`,
  latitude: 47.5 + Math.floor(n / 7) * 0.5,
  longitude: 28 + (n % 7) * 0.6,
  kind: 'land',
  closed: false,
  isoCountry: 'UA',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [{ lengthMeters: 900, surface: 'grass' }],
  ...(n === 24 ? {} : waiting),
}));

/** The database before the packs are installed, and after. */
function source(state: { installed: boolean }): AirportSource {
  const airports = (): GeneratorAirport[] =>
    pool.map((airport) => {
      if (!state.installed || airport.sceneryFolder !== true) return airport;
      const installed = { ...airport, installedScenery: true, notInXPlane: false };
      return installed;
    });
  return {
    search: () => [],
    airport: (ident) => {
      const found = airports().find((airport) => airport.ident === ident);
      return found && ({ ...found, sceneryPacks: [] } as unknown as AirportDetail);
    },
    generatorPool: airports,
    ourAirportsSnapshot: () => null,
    sceneryToInstall: (idents) =>
      airports()
        .filter((airport) => idents.includes(airport.ident) && needsInstall(airport))
        .map(({ ident, name }) => ({
          ident,
          name,
          inXPlane: false,
          packs: [{ packName: `${ident} pack`, file: `D:/Scenery/${ident}.zip` }],
        })),
  };
}

describe('a tour to downloaded scenery', () => {
  it('says what to install, and stops saying it once that is done', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-folder-tour-'));
    const state = { installed: false };
    const api = new TourApi({
      airports: source(state),
      tours: new TourLibrary(path.join(directory, 'tours'), 'test'),
      fmsFolder: () => path.join(directory ?? '', 'fms'),
    });
    const pinned = { seed: 7, plannedAt: '2027-06-15T06:00:00Z' };
    const request = GenerateCandidatesInput.parse({
      ...pinned,
      topology: RouteTopology.radialLoop,
      departure: 'G24',
      stops: 3,
      aircraftClass: AircraftClassId.lightPiston,
    });
    const found = api.generateCandidates(request);
    const stop = found.candidates[0]?.airports[1]?.ident ?? '';
    expect(found.sceneryToInstall?.find((each) => each.ident === stop)?.packs).toEqual([
      { packName: `${stop} pack`, file: `D:/Scenery/${stop}.zip` },
    ]);

    const { tour } = await api.saveTour({
      name: 'Downloads',
      request: { ...request, ...pinned },
      rank: 1,
    });
    const saved = await api.getTour({ id: tour.id });
    expect(saved.sceneryToInstall).toHaveLength(3);
    expect(saved.tour.warnings.map((warning) => warning.code)).toContain(WarningCode.notInXPlane);
    expect((await api.exportFms({ id: tour.id })).notInXPlane).toHaveLength(3);

    state.installed = true;
    const after = await api.getTour({ id: tour.id });
    expect(after.sceneryToInstall).toBeUndefined();
    expect(after.tour.stops.some((each) => each.notInXPlane)).toBe(false);
    expect(after.tour.warnings.map((warning) => warning.code)).not.toContain(
      WarningCode.notInXPlane,
    );
    expect((await api.exportFms({ id: tour.id })).notInXPlane).toBeUndefined();
  });
});
