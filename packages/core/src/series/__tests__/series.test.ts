import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import {
  AircraftClassId,
  RouteTopology,
  StopSurface,
  StopSurfaces,
} from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import { generateRoutes } from '../../generator/route-generator';
import type { SeriesTemplate } from '../series-types';
import {
  planSeries,
  SeriesError,
  SeriesErrorCode,
  seriesTourSeed,
  sharedLegRules,
} from '../series';

function field(
  ident: string,
  latitude: number,
  longitude: number,
  extra: Partial<GeneratorAirport> = {},
): GeneratorAirport {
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
    ...extra,
  };
}

// A 10 × 10 grid, about 20-25 NM apart, around 49.5°N 29.5°E; every third field paved.
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 10; row += 1) {
  for (let column = 0; column < 10; column += 1) {
    const paved = (row + column) % 3 === 0;
    pool.push(
      field(`G${row}${column}`, 47 + row * 0.4, 27 + column * 0.5, {
        runways: [{ lengthMeters: 1200, surface: paved ? 'asphalt' : 'grass' }],
        installedScenery: row === column,
      }),
    );
  }
}
pool.push(field('MOLD', 46.8, 27.0, { isoCountry: 'MD' }));

const template: SeriesTemplate = {
  name: 'Grass loops',
  aircraftClass: AircraftClassId.lightPiston,
  topology: RouteTopology.radialLoop,
  stops: 3,
  countries: ['UA'],
  departures: [],
  sceneryOnly: false,
  distinctStops: true,
  skipVisited: false,
  allowClosed: false,
  allowMilitary: false,
  seed: 42,
  plannedAt: '2026-06-01T08:00:00.000Z',
};

const idents = (entry: { candidate: { airports: readonly { ident: string }[] } | null }) =>
  entry.candidate?.airports.map((airport) => airport.ident) ?? [];

describe('planSeries', () => {
  it('makes the asked number of tours, each the same again for the same template', () => {
    const entries = planSeries(template, pool, [], 6);
    expect(entries).toHaveLength(6);
    expect(entries.every((entry) => entry.candidate !== null)).toBe(true);
    expect(entries.map(idents)).toEqual(planSeries(template, pool, [], 6).map(idents));
  });

  it('gives tour N the same route whether made alone or with the others', () => {
    const all = planSeries(template, pool, [], 5);
    const later = planSeries(template, pool, [], 5, 3);
    expect(later.map((entry) => entry.index)).toEqual([3, 4]);
    expect(later.map(idents)).toEqual(all.slice(3).map(idents));
  });

  it('does not stop twice at one airport across the series', () => {
    const stops = planSeries(template, pool, [], 5).flatMap((entry) => idents(entry).slice(1, -1));
    expect(new Set(stops).size).toBe(stops.length);
  });

  it('keeps every airport in the countries, and stops on the asked surface', () => {
    const entries = planSeries({ ...template, stopSurface: StopSurface.paved }, pool, [], 3);
    for (const entry of entries) {
      for (const airport of entry.candidate?.airports ?? []) {
        expect(airport.isoCountry).toBe('UA');
        expect(airport.runways.some((runway) => StopSurfaces.paved.includes(runway.surface))).toBe(
          true,
        );
      }
    }
  });

  it('keeps departures and stops within the radius of a base', () => {
    const base = pool.find((airport) => airport.ident === 'G55');
    if (base === undefined) throw new Error('no base');
    const entries = planSeries(
      { ...template, countries: [], base: 'G55', radiusNm: 60, distinctStops: false },
      pool,
      [],
      4,
    );
    for (const entry of entries) {
      for (const airport of entry.candidate?.airports ?? []) {
        expect(greatCircleDistanceNm(base, airport)).toBeLessThanOrEqual(60);
      }
    }
  });

  it('takes the given departures in turn', () => {
    const entries = planSeries(
      { ...template, departures: ['G00', 'G99'], distinctStops: false },
      pool,
      [],
      4,
    );
    expect(entries.map((entry) => idents(entry)[0])).toEqual(['G00', 'G99', 'G00', 'G99']);
  });

  it('draws a destination for point-to-point tours', () => {
    const entries = planSeries(
      { ...template, topology: RouteTopology.pointToPoint, stops: 2 },
      pool,
      [],
      3,
    );
    for (const entry of entries) {
      expect(entry.request?.destination).toBeDefined();
      expect(idents(entry).at(-1)).toBe(entry.request?.destination);
    }
  });

  it('leaves out visited airports as stops when asked', () => {
    const visited = pool.slice(0, 60).map((airport) => airport.ident);
    const stops = planSeries({ ...template, skipVisited: true }, pool, visited, 3).flatMap(
      (entry) => idents(entry).slice(1, -1),
    );
    expect(stops.length).toBeGreaterThan(0);
    expect(stops.some((ident) => visited.includes(ident))).toBe(false);
  });

  it('stores a request that gives the same route again', () => {
    const [entry] = planSeries(template, pool, [], 1);
    if (entry?.request === null || entry === undefined) throw new Error('no request');
    const again = generateRoutes(entry.request, pool).candidates[0];
    expect(again?.airports.map((airport) => airport.ident)).toEqual(idents(entry));
  });

  it('refuses a template without an area, and unknown airports', () => {
    const fail = (changes: Partial<SeriesTemplate>) => {
      try {
        planSeries({ ...template, ...changes }, pool, [], 1);
      } catch (error) {
        return error instanceof SeriesError ? error.code : 'other';
      }
      return 'none';
    };
    expect(fail({ countries: [] })).toBe(SeriesErrorCode.noArea);
    expect(fail({ departures: ['NOPE'] })).toBe(SeriesErrorCode.unknownAirport);
  });

  it('gives neighbouring indexes different seeds', () => {
    expect(seriesTourSeed(1, 0)).not.toBe(seriesTourSeed(1, 1));
    expect(seriesTourSeed(1, 0)).not.toBe(seriesTourSeed(2, 0));
  });
});

describe('a series clearing customs', () => {
  it('asks each tour to clear customs; older templates do not', () => {
    const [entry] = planSeries({ ...template, clearCustoms: true }, pool, [], 1);
    expect(entry?.request?.clearCustoms).toBe(true);
    expect(planSeries(template, pool, [], 1)[0]?.request?.clearCustoms).toBeUndefined();
  });
});

describe('leg rules shared across a series', () => {
  it("leaves a leg's route string and a departure window by date with that leg", () => {
    expect(
      sharedLegRules({
        maxTouchdownFpm: 300,
        routeString: 'DCT',
        departureWindow: { from: '06:00', to: '10:00' },
      }),
    ).toEqual({ maxTouchdownFpm: 300, departureWindow: { from: '06:00', to: '10:00' } });
    expect(
      sharedLegRules({
        timeLimitMinutes: 90,
        departureWindow: { from: '2027-06-15T06:00:00Z', to: '2027-06-15T10:00:00Z' },
      }),
    ).toEqual({ timeLimitMinutes: 90 });
    expect(sharedLegRules({ routeString: 'DCT' })).toBeNull();
    expect(sharedLegRules(null)).toBeNull();
  });
});
