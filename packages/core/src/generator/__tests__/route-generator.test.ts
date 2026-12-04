import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import { AircraftClassId, AircraftClasses, RouteTopology } from '../generator.constants';
import {
  GeneratorProblem,
  WarningCode,
  type GeneratorAirport,
  type GeneratorRequest,
} from '../generator-types';
import { generateRoutes } from '../route-generator';

/** An airfield; by default a 900 m grass strip, open, no scenery. */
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
    runways: [{ lengthMeters: 900, surface: 'grass' }],
    ...extra,
  };
}

/** A grid of airfields 0.5° apart (about 30 NM north–south) around 49°N 30°E. */
function grid(size = 12): GeneratorAirport[] {
  const airports: GeneratorAirport[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      airports.push(field(`G${row}-${column}`, 47 + row * 0.5, 27 + column * 0.6));
    }
  }
  return airports;
}

const loop: GeneratorRequest = {
  topology: RouteTopology.radialLoop,
  departure: 'G6-6',
  stops: 4,
  aircraftClass: AircraftClassId.lightPiston,
  seed: 42,
};

function idents(result: ReturnType<typeof generateRoutes>): string[][] {
  return result.candidates.map((candidate) => candidate.airports.map((airport) => airport.ident));
}

describe('route generator', () => {
  it('gives the same candidates for the same seed', () => {
    const pool = grid();
    expect(idents(generateRoutes(loop, pool))).toEqual(idents(generateRoutes(loop, pool)));
  });

  it('gives other candidates for another seed', () => {
    const pool = grid();
    expect(idents(generateRoutes({ ...loop, seed: 7 }, pool))).not.toEqual(
      idents(generateRoutes(loop, pool)),
    );
  });

  it('builds radial loops that return to the base with legs in range', () => {
    const result = generateRoutes(loop, grid());
    const { min, max } = AircraftClasses[AircraftClassId.lightPiston].legNm;
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      const route = candidate.airports.map((airport) => airport.ident);
      expect(route[0]).toBe('G6-6');
      expect(route.at(-1)).toBe('G6-6');
      expect(route).toHaveLength(loop.stops + 2);
      expect(new Set(route.slice(0, -1)).size).toBe(route.length - 1);
      for (const leg of candidate.legs) {
        expect(leg.distanceNm).toBeGreaterThanOrEqual(min);
        expect(leg.distanceNm).toBeLessThanOrEqual(max);
      }
    }
  });

  it('builds point-to-point routes that come closer to the destination with each leg', () => {
    const pool = grid();
    const result = generateRoutes(
      {
        ...loop,
        topology: RouteTopology.pointToPoint,
        departure: 'G0-0',
        destination: 'G11-11',
        stops: 3,
      },
      pool,
    );
    expect(result.candidates.length).toBeGreaterThan(0);
    const destination = pool.find((airport) => airport.ident === 'G11-11') as GeneratorAirport;
    for (const candidate of result.candidates) {
      expect(candidate.airports.at(-1)?.ident).toBe('G11-11');
      const toEnd = candidate.airports.map((airport) =>
        greatCircleDistanceNm(airport, destination),
      );
      for (let index = 1; index < toEnd.length; index += 1) {
        expect(toEnd[index]).toBeLessThan(toEnd[index - 1] as number);
      }
    }
  });

  it('sorts candidates by score and shows the parts of each score', () => {
    const { candidates } = generateRoutes(loop, grid());
    const totals = candidates.map((candidate) => candidate.score.total);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    for (const part of [
      'legFit',
      'variety',
      'scenery',
      'gaSuitability',
      'alternates',
      'spread',
    ] as const) {
      expect(candidates[0]?.score[part]).toBeGreaterThanOrEqual(0);
      expect(candidates[0]?.score[part]).toBeLessThanOrEqual(100);
    }
  });

  it('never uses a hub when avoiding hubs and other airports fit', () => {
    const pool = grid().map((airport) =>
      airport.ident.endsWith('-5') ? { ...airport, airportType: 'large_airport' } : airport,
    );
    const result = generateRoutes(loop, pool);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.airports.some((airport) => airport.ident.endsWith('-5'))).toBe(false);
      for (const leg of candidate.legs) {
        expect(leg.alternates.some((alternate) => alternate.ident.endsWith('-5'))).toBe(false);
      }
    }
  });

  it('uses a hub with a warning when nothing else fits', () => {
    const pool = [
      field('BASE', 50, 30),
      field('HUB', 50, 31.5, { airportType: 'large_airport', scheduledService: true }),
      field('END', 50, 33),
    ];
    const result = generateRoutes(
      {
        ...loop,
        topology: RouteTopology.pointToPoint,
        departure: 'BASE',
        destination: 'END',
        stops: 1,
      },
      pool,
    );
    expect(result.candidates[0]?.airports.map((airport) => airport.ident)).toEqual([
      'BASE',
      'HUB',
      'END',
    ]);
    expect(result.candidates[0]?.warnings).toContainEqual({
      code: WarningCode.hubUsed,
      ident: 'HUB',
    });
  });

  it('does not warn about a hub the user chose as departure', () => {
    const pool = grid().map((airport) =>
      airport.ident === 'G6-6'
        ? { ...airport, airportType: 'large_airport', scheduledService: true }
        : airport,
    );
    for (const candidate of generateRoutes(loop, pool).candidates) {
      expect(candidate.warnings.some((w) => w.code === WarningCode.hubUsed)).toBe(false);
    }
  });

  it('gives every leg alternates, or says there is none within the radius', () => {
    const lonely = [field('A', 50, 30), field('B', 50, 31.5), field('C', 50, 33)];
    const result = generateRoutes(
      { ...loop, topology: RouteTopology.pointToPoint, departure: 'A', destination: 'C', stops: 1 },
      lonely,
    );
    const candidate = result.candidates[0];
    expect(candidate?.warnings.filter((w) => w.code === WarningCode.noAlternate)).toHaveLength(2);

    for (const busy of generateRoutes(loop, grid()).candidates) {
      for (const leg of busy.legs) {
        expect(leg.alternates.length).toBeGreaterThan(0);
        expect(leg.alternates.map((a) => a.ident)).not.toContain(leg.to);
        expect(leg.alternates.map((a) => a.ident)).not.toContain(leg.from);
      }
    }
  });

  it('keeps short strips for STOL and leaves them out for a light piston', () => {
    const strips = grid().map((airport) => ({
      ...airport,
      runways: [{ lengthMeters: 350, surface: 'dirt' }],
    }));
    expect(
      generateRoutes({ ...loop, aircraftClass: AircraftClassId.stol }, strips).candidates.length,
    ).toBeGreaterThan(0);
    expect(generateRoutes(loop, strips).problem).toBe(GeneratorProblem.departureUnsuitable);
  });

  it('uses closed airports only when allowed, and says so', () => {
    const pool = grid().map((airport) =>
      airport.ident === 'G6-6' ? airport : { ...airport, closed: true },
    );
    expect(generateRoutes(loop, pool).problem).toBe(GeneratorProblem.noRoute);
    const allowed = generateRoutes({ ...loop, allowClosed: true }, pool);
    expect(allowed.candidates[0]?.warnings.some((w) => w.code === WarningCode.closedAirport)).toBe(
      true,
    );
  });

  it('stays inside the requested countries', () => {
    const pool = grid().map((airport) =>
      airport.longitude > 31.5 ? { ...airport, isoCountry: 'MD' } : airport,
    );
    for (const candidate of generateRoutes({ ...loop, countries: ['UA'] }, pool).candidates) {
      expect(candidate.airports.every((airport) => airport.isoCountry === 'UA')).toBe(true);
    }
  });

  it('names what is wrong with the request', () => {
    expect(generateRoutes({ ...loop, departure: 'NONE' }, grid()).problem).toBe(
      GeneratorProblem.unknownDeparture,
    );
    expect(generateRoutes({ ...loop, topology: RouteTopology.pointToPoint }, grid()).problem).toBe(
      GeneratorProblem.noDestination,
    );
  });
});
