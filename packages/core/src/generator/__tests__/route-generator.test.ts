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
import { pathDistanceNm } from '../route-builder';
import { planMustPass } from '../must-pass';
import { legSightPlaces, SightIndex } from '../../sights/sight-index';
import { SightKind } from '../../sights/sights.constants';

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
    military: false,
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
  /** A June morning in Ukraine (09:00 local): the whole loop fits in daylight. */
  plannedAt: '2027-06-15T06:00:00.000Z',
};

function idents(result: ReturnType<typeof generateRoutes>): string[][] {
  return result.candidates.map((candidate) => candidate.airports.map((airport) => airport.ident));
}

/** The value, or a failed test when it is missing. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

describe('route generator', () => {
  it("puts an event's overflow airports first among the last leg's alternates", () => {
    const pool = grid();
    const request: GeneratorRequest = {
      ...loop,
      topology: RouteTopology.pointToPoint,
      departure: 'G0-0',
      destination: 'G11-11',
      stops: 3,
    };
    const lastAlternates = (result: ReturnType<typeof generateRoutes>): string[] =>
      present(present(result.candidates[0]).legs.at(-1)).alternates.map(
        (alternate) => alternate.ident,
      );
    const plain = lastAlternates(generateRoutes(request, pool));
    expect(plain.length).toBeGreaterThan(1);
    const overflow = present(plain.at(-1));
    const event = {
      name: 'Grid fly-in',
      url: null,
      startDate: '2027-07-20',
      endDate: '2027-07-26',
      alternates: [overflow.toLowerCase(), 'FAR-AWAY'],
    };
    const withEvent = lastAlternates(generateRoutes({ ...request, event }, pool));
    expect(withEvent[0]).toBe(overflow);
    expect(withEvent).not.toContain('FAR-AWAY');
    expect([...withEvent].sort()).toEqual([...plain].sort());
  });

  it('flies a seaplane from lake to lake, past the land strips between them', () => {
    const lakes = grid().map((airport, index) =>
      index % 3 === 0
        ? {
            ...airport,
            kind: 'seaplane-base',
            runways: [{ lengthMeters: 1000, surface: 'water', kind: 'water' as const }],
          }
        : airport,
    );
    const base = lakes.find((airport) => airport.kind === 'seaplane-base');
    const result = generateRoutes(
      { ...loop, departure: base?.ident ?? '', aircraftClass: AircraftClassId.seaplane },
      lakes,
    );
    expect(result.problem).toBeUndefined();
    expect(result.candidates.length).toBeGreaterThan(0);
    const kinds = new Map(lakes.map((airport) => [airport.ident, airport.kind]));
    for (const candidate of result.candidates) {
      for (const stop of candidate.airports) expect(kinds.get(stop.ident)).toBe('seaplane-base');
    }
  });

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

  it('lets an ultralight use field strips too short for STOL', () => {
    const fields = grid().map((airport) => ({
      ...airport,
      runways: [{ lengthMeters: 180, surface: 'grass' }],
    }));
    const ultralight = generateRoutes(
      { ...loop, aircraftClass: AircraftClassId.ultralight },
      fields,
    );
    expect(ultralight.problem).not.toBe(GeneratorProblem.departureUnsuitable);
    expect(generateRoutes({ ...loop, aircraftClass: AircraftClassId.stol }, fields).problem).toBe(
      GeneratorProblem.departureUnsuitable,
    );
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

  it('chooses preferred airports more often', () => {
    const pool = grid();
    const preferred = pool.filter((airport) => airport.ident.endsWith('-7')).map((a) => a.ident);
    const count = (result: ReturnType<typeof generateRoutes>) =>
      idents(result)
        .flat()
        .filter((ident) => preferred.includes(ident)).length;
    let plain = 0;
    let favoured = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      plain += count(generateRoutes({ ...loop, seed }, pool));
      favoured += count(generateRoutes({ ...loop, seed, preferred }, pool));
    }
    expect(favoured).toBeGreaterThan(plain);
  });

  it('stops only at airports not avoided, though the base may be one', () => {
    const pool = grid();
    const visited = [
      'G6-6',
      ...pool.filter((airport) => airport.latitude < 50).map((a) => a.ident),
    ];
    const result = generateRoutes({ ...loop, avoided: visited }, pool);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      const stops = candidate.airports.slice(1, -1).map((airport) => airport.ident);
      expect(stops.some((ident) => visited.includes(ident))).toBe(false);
      expect(candidate.airports[0]?.ident).toBe('G6-6');
    }
  });

  it('leaves military airfields out unless allowed, and names them when used', () => {
    const pool = grid().map((airport, index) =>
      index % 2 === 0 && airport.ident !== 'G6-6' ? { ...airport, military: true } : airport,
    );
    const military = new Set(pool.filter((a) => a.military).map((a) => a.ident));
    for (const candidate of generateRoutes(loop, pool).candidates) {
      expect(candidate.airports.some((airport) => military.has(airport.ident))).toBe(false);
      for (const leg of candidate.legs) {
        expect(leg.alternates.some((alternate) => military.has(alternate.ident))).toBe(false);
      }
    }
    const allowed = generateRoutes({ ...loop, allowMilitary: true }, pool).candidates;
    expect(
      allowed.some((c) => c.warnings.some((w) => w.code === WarningCode.militaryAirport)),
    ).toBe(true);
  });

  it('keeps to the longest total and to the loop radius', () => {
    const short = generateRoutes({ ...loop, maxTotalNm: 300 }, grid()).candidates;
    expect(short.length).toBeGreaterThan(0);
    for (const candidate of short) expect(candidate.totalNm).toBeLessThanOrEqual(300);
    const base = present(grid().find((airport) => airport.ident === 'G6-6'));
    const near = generateRoutes({ ...loop, maxRadiusNm: 70 }, grid()).candidates;
    expect(near.length).toBeGreaterThan(0);
    for (const candidate of near) {
      for (const airport of candidate.airports) {
        expect(greatCircleDistanceNm(base, airport)).toBeLessThanOrEqual(70);
      }
    }
  });

  it('gives legs times, magnetic courses and a daylight part of the score', () => {
    const candidate = present(generateRoutes(loop, grid()).candidates[0]);
    const leg = present(candidate.legs[0]);
    expect(leg.departAt).toBe(loop.plannedAt);
    expect(leg.variation).toBeGreaterThan(0); // east in Ukraine
    expect(leg.courseMagnetic).toBeCloseTo((leg.courseTrue - leg.variation + 360) % 360, 6);
    expect(candidate.flightMinutes).toBe(candidate.legs.reduce((sum, l) => sum + l.minutes, 0));
    expect(candidate.score.daylight).toBe(100);
    expect(candidate.days).toBe(1);
  });

  it('marks VFR legs flown in the dark', () => {
    // Above 78°N on the winter solstice the sun does not come up at all.
    const arctic = grid().map((airport) => ({ ...airport, latitude: airport.latitude + 31 }));
    const dark = generateRoutes(
      { ...loop, plannedAt: '2026-12-21T11:00:00.000Z', legMinNm: 20, legMaxNm: 60 },
      arctic,
    ).candidates[0];
    expect(dark?.warnings.some((warning) => warning.code === WarningCode.darkLeg)).toBe(true);
    expect(dark?.score.daylight).toBe(0);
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

describe('hub and spoke', () => {
  const hub: GeneratorRequest = {
    ...loop,
    topology: RouteTopology.hubAndSpoke,
    stops: 3,
    spokeStops: 1,
  };

  it('flies out from the base and back, spoke after spoke', () => {
    const result = generateRoutes(hub, grid());
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.request.spokeStops).toBe(1);
    for (const route of idents(result)) {
      // Base, stop, base, stop, base, stop, base.
      expect(route).toHaveLength(7);
      expect(route.filter((_ident, index) => index % 2 === 0)).toEqual(Array(4).fill('G6-6'));
      const stops = route.filter((ident) => ident !== 'G6-6');
      expect(new Set(stops).size).toBe(stops.length);
    }
  });

  it('takes several stops on a spoke, and clamps what it is asked', () => {
    const result = generateRoutes({ ...hub, stops: 99, spokeStops: 2 }, grid());
    expect(result.request.stops).toBe(8);
    const two = generateRoutes({ ...hub, stops: 2, spokeStops: 2 }, grid());
    for (const route of idents(two)) {
      expect(route).toHaveLength(7);
      expect([route[0], route[3], route[6]]).toEqual(['G6-6', 'G6-6', 'G6-6']);
    }
  });

  it('is the same for the same seed, and leaves spokeStops out of other shapes', () => {
    expect(idents(generateRoutes(hub, grid()))).toEqual(idents(generateRoutes(hub, grid())));
    expect(generateRoutes({ ...loop, spokeStops: 2 }, grid()).request.spokeStops).toBeUndefined();
  });
});

describe('clear customs at the border', () => {
  const pool = [
    field('PL-0001', 49.68, 21.75, { isoCountry: 'PL' }),
    field('EPRZ', 50.11, 22.02, { isoCountry: 'PL' }),
    field('UKLL', 49.81, 23.96),
    field('UA-0001', 49.3, 25.2),
  ];
  const request: GeneratorRequest = {
    topology: RouteTopology.pointToPoint,
    departure: 'PL-0001',
    destination: 'UA-0001',
    stops: 0,
    aircraftClass: AircraftClassId.lightPiston,
    seed: 1,
    plannedAt: '2027-06-15T06:00:00.000Z',
  };

  it('puts in an airport of entry on each side of the border', () => {
    const result = generateRoutes({ ...request, clearCustoms: true }, pool);
    expect(idents(result)[0]).toEqual(['PL-0001', 'EPRZ', 'UKLL', 'UA-0001']);
    const warnings = present(result.candidates[0]).warnings;
    expect(warnings.some((warning) => warning.code === WarningCode.customsMissing)).toBe(false);
  });

  it('flies straight across without the rule', () => {
    const result = generateRoutes(request, pool);
    expect(idents(result)[0]).toEqual(['PL-0001', 'UA-0001']);
  });

  it('warns when no airport of entry suits the aircraft', () => {
    const result = generateRoutes(
      { ...request, clearCustoms: true },
      pool.filter((airport) => airport.ident !== 'EPRZ'),
    );
    expect(idents(result)[0]).toEqual(['PL-0001', 'UKLL', 'UA-0001']);
    expect(present(result.candidates[0]).warnings).toContainEqual({
      code: WarningCode.customsMissing,
      leg: 0,
      ident: 'PL-0001',
    });
  });
});

describe('routes past sights', () => {
  const pool = grid();
  // Sights only west of the base: a dense field of them between the columns.
  const sights = new SightIndex(
    Array.from({ length: 60 }, (_, n) => ({
      id: n + 1,
      latitude: 48.6 + (n % 10) * 0.12,
      longitude: 27.3 + Math.floor(n / 10) * 0.25,
      sitelinks: 20,
      kind: SightKind.castle,
    })),
  );
  const passed = (result: ReturnType<typeof generateRoutes>): number => {
    const best = present(result.candidates[0]);
    return best.legs.reduce((sum, leg) => {
      const a = present(best.airports.find((airport) => airport.ident === leg.from));
      const b = present(best.airports.find((airport) => airport.ident === leg.to));
      return sum + (legSightPlaces(a, b, sights)?.length ?? 0);
    }, 0);
  };

  it('scores sights only when the request prefers them', () => {
    expect(generateRoutes(loop, pool, sights).candidates[0]?.score.sights).toBeUndefined();
    const preferred = generateRoutes({ ...loop, preferSights: true }, pool, sights);
    expect(preferred.candidates[0]?.score.sights).toBeGreaterThan(0);
    expect(generateRoutes({ ...loop, preferSights: true }, pool).candidates[0]?.score.sights).toBe(
      undefined,
    );
  });

  it('puts routes past more sights first', () => {
    const plain = generateRoutes(loop, pool, sights);
    const preferred = generateRoutes(
      { ...loop, preferSights: true, scoreWeights: { sights: 5 } },
      pool,
      sights,
    );
    expect(passed(preferred)).toBeGreaterThan(passed(plain));
  });
});

describe('places to fly over', () => {
  const pool = grid();
  // Between two columns north-east of the base, off any airport.
  const castle = { name: 'Castle', latitude: 50.25, longitude: 30.9 };

  it('makes each place a waypoint of a leg, and the leg as long as the way through it', () => {
    const result = generateRoutes({ ...loop, mustPass: [castle] }, pool);
    const best = present(result.candidates[0]);
    const all = (best.waypoints ?? []).flat();
    expect(all).toEqual([
      { ident: null, name: 'Castle', latitude: 50.25, longitude: 30.9, radiusNm: null },
    ]);
    const leg = (best.waypoints ?? []).findIndex((list) => list.length > 0);
    const { from, to, distanceNm } = present(best.legs[leg]);
    const a = present(pool.find((airport) => airport.ident === from));
    const b = present(pool.find((airport) => airport.ident === to));
    expect(distanceNm).toBeCloseTo(pathDistanceNm(a, [castle], b), 1);
  });

  it('keeps routes whose bent legs fit the longest leg', () => {
    const result = generateRoutes({ ...loop, mustPass: [castle] }, pool);
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(candidate.warnings.map((warning) => warning.code)).not.toContain(
        WarningCode.legTooLong,
      );
      expect((candidate.waypoints ?? []).flat()).toHaveLength(1);
    }
    expect(generateRoutes(loop, pool).candidates[0]?.waypoints).toBeUndefined();
  });

  it('picks stops that bring the route past the place', () => {
    const far = { latitude: 51.7, longitude: 32.5 };
    const detours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => {
      const best = present(generateRoutes({ ...loop, seed, mustPass: [far] }, pool).candidates[0]);
      return present(planMustPass(best.airports, [far])).detourNm;
    });
    expect(detours.reduce((sum, nm) => sum + nm, 0) / detours.length).toBeLessThan(6);
  });
});
