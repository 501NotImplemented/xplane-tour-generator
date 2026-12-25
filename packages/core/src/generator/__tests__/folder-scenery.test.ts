// Airports whose scenery is downloaded, not installed (folder-scenery.ts).
import { describe, expect, it } from 'vitest';
import { FolderScenery, needsInstall } from '../../airports/scenery-folder';
import { folderSceneryPool, folderWeights, sceneryAllows } from '../folder-scenery';
import { AircraftClassId, RouteTopology } from '../generator.constants';
import type { GeneratorAirport, GeneratorRequest } from '../generator-types';
import { generateRoutes } from '../route-generator';

function field(ident: string, latitude: number, longitude: number): GeneratorAirport {
  return {
    ident,
    name: ident,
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

/** Airfields about 30 NM apart; every ninth waits in a folder, half of those X-Plane lacks. */
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 12; row += 1) {
  for (let column = 0; column < 12; column += 1) {
    const plain = field(`G${row}-${column}`, 47 + row * 0.5, 27 + column * 0.6);
    const waits = row % 3 === 1 && column % 3 === 1;
    pool.push(
      waits
        ? {
            ...plain,
            sceneryFolder: true,
            ...(column % 2 === 0 ? { notInXPlane: true as const } : {}),
          }
        : plain,
    );
  }
}

const loop: GeneratorRequest = {
  topology: RouteTopology.radialLoop,
  departure: 'G6-6',
  stops: 4,
  aircraftClass: AircraftClassId.lightPiston,
  seed: 42,
  plannedAt: '2027-06-15T06:00:00.000Z',
};

const stopsOf = (request: GeneratorRequest, airports = pool): GeneratorAirport[] =>
  generateRoutes(request, airports).candidates.flatMap((candidate) =>
    candidate.airports.filter((airport) => airport.ident !== request.departure),
  );
const share = (stops: readonly GeneratorAirport[]): number =>
  stops.filter((airport) => airport.sceneryFolder === true).length / stops.length;

describe('routes and scenery folders', () => {
  it('go to those airports far more often unless told otherwise', () => {
    const preferred = share(stopsOf(loop));
    expect(share(pool)).toBeLessThan(0.12);
    expect(preferred).toBeGreaterThan(0.4);
    expect(share(stopsOf({ ...loop, folderScenery: FolderScenery.prefer }))).toBe(preferred);
  });

  it('may stop where X-Plane has no airport yet, but never count on it as an alternate', () => {
    const { candidates } = generateRoutes({ ...loop, candidates: 10 }, pool);
    expect(
      candidates.some((candidate) => candidate.airports.some((stop) => stop.notInXPlane)),
    ).toBe(true);
    const missing = new Set(pool.filter((each) => each.notInXPlane).map((each) => each.ident));
    const alternates = candidates.flatMap((candidate) =>
      candidate.legs.flatMap((leg) => leg.alternates.map((alternate) => alternate.ident)),
    );
    expect(alternates.length).toBeGreaterThan(0);
    expect(alternates.filter((ident) => missing.has(ident))).toEqual([]);
  });

  it('told to ignore the folders, come out as if there were none', () => {
    const without = pool
      .filter((airport) => airport.notInXPlane !== true)
      .map((airport) => {
        const plain: { -readonly [Key in keyof GeneratorAirport]: GeneratorAirport[Key] } = {
          ...airport,
        };
        delete plain.sceneryFolder;
        return plain;
      });
    expect(stopsOf({ ...loop, folderScenery: FolderScenery.ignore })).toEqual(
      stopsOf({ ...loop, folderScenery: FolderScenery.ignore }, without),
    );
  });

  it('with no folder, are the same as before the folders existed', () => {
    const weight = (airport: GeneratorAirport) => airport.latitude;
    const plain = folderSceneryPool(pool, FolderScenery.ignore);
    expect(folderWeights(plain, (airport) => airport, weight)).toBe(weight);
  });

  it('told so, stop nowhere else', () => {
    const near = { ...loop, stops: 1, folderScenery: FolderScenery.only };
    const stops = stopsOf(near);
    expect(stops.length).toBeGreaterThan(0);
    expect(share(stops)).toBe(1);
  });

  it('allow installed or downloaded when both are asked for', () => {
    const plain = field('AAAA', 0, 0);
    const installed = { ...plain, installedScenery: true };
    const waiting = { ...plain, sceneryFolder: true as const };
    const allowed = (airport: GeneratorAirport) => sceneryAllows(airport, true, FolderScenery.only);
    expect([plain, installed, waiting].map(allowed)).toEqual([false, true, true]);
  });
});

describe('needsInstall', () => {
  it('is over once the scenery is installed', () => {
    expect(needsInstall({ installedScenery: false, sceneryFolder: true })).toBe(true);
    expect(needsInstall({ installedScenery: true, sceneryFolder: true })).toBe(false);
    expect(needsInstall({ installedScenery: false })).toBe(false);
  });
});
