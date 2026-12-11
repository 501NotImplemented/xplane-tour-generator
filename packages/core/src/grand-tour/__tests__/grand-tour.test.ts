import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import { GrandStageBy, GrandTourLimit } from '../grand-tour.constants';
import type { GrandTourRequest } from '../grand-tour-types';
import {
  connectingStops,
  GrandTourError,
  grandTourRegions,
  grandTourTargets,
  planGrandTour,
  visitingOrder,
} from '../grand-tour';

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
    isoRegion: longitude < 30 ? 'UA-46' : 'UA-32',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 900, surface: 'grass' }],
    ...extra,
  };
}

// A 6 × 6 grid, 0.5° apart (about 20-30 NM), around 49°N 28.5°E.
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 6; row += 1) {
  for (let column = 0; column < 6; column += 1) {
    pool.push(field(`G${row}${column}`, 48 + row * 0.5, 27 + column * 0.6));
  }
}
const extras = [
  field('SHRT', 48.2, 27.2, { runways: [{ lengthMeters: 200, surface: 'grass' }] }),
  field('MIL1', 48.4, 27.4, { military: true }),
  field('SHUT', 48.6, 27.6, { closed: true }),
  field('MOLD', 47.5, 27.0, { isoCountry: 'MD', isoRegion: 'MD-CU' }),
];
pool.push(...extras);

const request: GrandTourRequest = {
  countries: ['UA'],
  regions: [],
  aircraftClass: AircraftClassId.lightPiston,
  start: 'G00',
  returnHome: false,
  stageLegs: 6,
  skipVisited: true,
  onlyInstalledScenery: false,
  avoidHubs: true,
  allowClosed: false,
  allowMilitary: false,
};

const routeLength = (points: readonly GeneratorAirport[], order: readonly number[]) =>
  order.slice(1).reduce((sum, index, at) => {
    const from = points[order[at] ?? 0];
    const to = points[index];
    return from === undefined || to === undefined ? sum : sum + greatCircleDistanceNm(from, to);
  }, 0);

describe('grand tour targets', () => {
  it('takes the usable airports of the area, not the start', () => {
    const targets = grandTourTargets(pool, request).map((airport) => airport.ident);
    expect(targets).toHaveLength(35);
    expect(targets).not.toContain('G00');
    for (const left of ['SHRT', 'MIL1', 'SHUT', 'MOLD']) expect(targets).not.toContain(left);
    expect(
      grandTourTargets(pool, { ...request, allowMilitary: true, allowClosed: true }).map(
        (airport) => airport.ident,
      ),
    ).toEqual(expect.arrayContaining(['MIL1', 'SHUT']));
  });

  it('narrows to regions and lists them with counts', () => {
    // Five columns west of 30°E (the start among them), one east of it.
    expect(grandTourRegions(pool, request)).toEqual([
      { code: 'UA-46', count: 29 },
      { code: 'UA-32', count: 6 },
    ]);
    const west = grandTourTargets(pool, { ...request, regions: ['UA-46'] });
    expect(west.every((airport) => airport.isoRegion === 'UA-46')).toBe(true);
  });
});

describe('visiting order', () => {
  it('starts at the start, visits every point once and untangles a crossing', () => {
    // A square visited corner to corner crosses itself; 2-opt makes it a ring.
    const square = [field('A', 48, 27), field('C', 49, 28), field('B', 48, 28), field('D', 49, 27)];
    const order = visitingOrder(square, true);
    expect(order[0]).toBe(0);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    const crossed = [0, 1, 2, 3];
    expect(routeLength(square, [...order, 0])).toBeLessThan(routeLength(square, [...crossed, 0]));
  });

  it('is shorter than the order the airports came in', () => {
    const shuffled = [...pool.slice(0, 36)].sort((a, b) => a.name.localeCompare(b.name) * -1);
    const order = visitingOrder(shuffled, false);
    expect(routeLength(shuffled, order)).toBeLessThan(
      routeLength(
        shuffled,
        shuffled.map((_, index) => index),
      ),
    );
  });
});

describe('connecting stops', () => {
  const legMax = AircraftClasses[AircraftClassId.ultralight].legNm.max;

  it('chains airports within a leg of each other', () => {
    const from = present(pool.find((airport) => airport.ident === 'G00'));
    const to = present(pool.find((airport) => airport.ident === 'G55'));
    const chain = present(connectingStops(from, to, pool, legMax));
    const hops = [from, ...chain, to];
    for (let index = 1; index < hops.length; index += 1) {
      expect(
        greatCircleDistanceNm(present(hops[index - 1]), present(hops[index])),
      ).toBeLessThanOrEqual(legMax);
    }
  });

  it('gives up when nothing is near', () => {
    const island = field('ISLE', 30, 10);
    const from = present(pool[0]);
    expect(connectingStops(from, island, pool, legMax)).toBeUndefined();
  });
});

describe('planning a grand tour', () => {
  it('visits every target once, in stages that join up', () => {
    const plan = planGrandTour(pool, request);
    expect(plan.area).toHaveLength(35);
    expect(plan.targets).toHaveLength(35);
    expect(plan.unreachable).toEqual([]);
    expect(plan.legs).toBe(35);
    expect(plan.stages).toHaveLength(6);
    expect(plan.stages[0]?.stops[0]?.ident).toBe('G00');
    for (let index = 1; index < plan.stages.length; index += 1) {
      expect(plan.stages[index]?.stops[0]).toEqual(plan.stages[index - 1]?.stops.at(-1));
    }
    const visits = plan.stages.flatMap((stage) => stage.stops.slice(1).map((stop) => stop.ident));
    expect(new Set(visits).size).toBe(35);
    expect(plan.distanceNm).toBeGreaterThan(0);
    expect(plan.flightMinutes).toBeCloseTo(
      (plan.distanceNm / AircraftClasses[AircraftClassId.lightPiston].cruiseKts) * 60,
    );
    // The same airports and request, the same route.
    expect(planGrandTour(pool, request)).toEqual(plan);
  });

  it('returns home and skips what was visited', () => {
    const plan = planGrandTour(pool, { ...request, returnHome: true }, new Set(['G11', 'G22']));
    expect(plan.skippedVisited).toBe(2);
    expect(plan.targets).not.toContain('G11');
    expect(plan.area).toContain('G11');
    expect(plan.stages.at(-1)?.stops.at(-1)?.ident).toBe('G00');
    const kept = planGrandTour(pool, { ...request, skipVisited: false }, new Set(['G11']));
    expect(kept.targets).toContain('G11');
  });

  it('adds connecting stops and names what it cannot reach', () => {
    const far = [
      ...pool,
      field('FAR1', 51.5, 31, { isoCountry: 'BY' }),
      field('FAR2', 52.2, 31.5, { isoCountry: 'BY' }),
      field('UAFR', 52.9, 32),
      field('ISLE', 30, 10),
    ];
    const plan = planGrandTour(far, { ...request, countries: ['UA'] });
    expect(plan.connectors).toBeGreaterThan(0);
    const all = plan.stages.flatMap((stage) => stage.stops);
    expect(all.some((stop) => stop.connector && stop.ident.startsWith('FAR'))).toBe(true);
    const islandPlan = planGrandTour([...pool, field('ISLE', 30, 10)], request);
    expect(islandPlan.unreachable).toEqual(['ISLE']);
    expect(islandPlan.targets).not.toContain('ISLE');
  });

  it('refuses an unknown start and too many targets', () => {
    expect(() => planGrandTour(pool, { ...request, start: 'NONE' })).toThrow(GrandTourError);
    const crowd = Array.from({ length: GrandTourLimit.maxTargets + 1 }, (_, index) =>
      field(`C${index}`, 48 + (index % 40) * 0.05, 27 + Math.floor(index / 40) * 0.05),
    );
    expect(() => planGrandTour([...pool, ...crowd], request)).toThrow(/at most/);
  });
});

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('missing');
  return value;
}

describe('stages by flying hours or by region', () => {
  const cruise = AircraftClasses[AircraftClassId.lightPiston].cruiseKts;
  const legsOf = (plan: ReturnType<typeof planGrandTour>) =>
    plan.stages.map((stage) => stage.stops.length - 1);

  it('cuts a stage before it would pass the hours, each part starting where the last ended', () => {
    const plan = planGrandTour(pool, { ...request, stageBy: GrandStageBy.hours, stageHours: 1 });
    for (const stage of plan.stages) {
      const minutes = (stage.distanceNm / cruise) * 60;
      expect(stage.stops.length - 1 === 1 || minutes <= 60).toBe(true);
      expect(stage.stops.length - 1).toBeLessThanOrEqual(request.stageLegs);
    }
    plan.stages.slice(1).forEach((stage, index) => {
      const before = plan.stages[index]?.stops;
      expect(stage.stops[0]?.ident).toBe(before?.[before.length - 1]?.ident);
    });
    expect(legsOf(plan).reduce((sum, legs) => sum + legs, 0)).toBe(plan.legs);
  });

  it('starts a new stage where the route enters another region', () => {
    const plan = planGrandTour(pool, {
      ...request,
      stageBy: GrandStageBy.region,
      stageLegs: GrandTourLimit.maxStageLegs,
    });
    const regionOf = (ident: string) => pool.find((airport) => airport.ident === ident)?.isoRegion;
    for (const stage of plan.stages) {
      const regions = new Set(stage.stops.slice(1).map((stop) => regionOf(stop.ident)));
      expect(regions.size).toBe(1);
    }
    expect(plan.stages.length).toBeGreaterThan(1);
  });

  it('keeps every N legs for grand tours saved before', () => {
    const plan = planGrandTour(pool, request);
    expect(
      legsOf(plan)
        .slice(0, -1)
        .every((legs) => legs === request.stageLegs),
    ).toBe(true);
  });
});

describe('a drawn area', () => {
  // Around the grid's first two columns (longitude 27 and 27.6), every row.
  const polygon = [
    [26.8, 47.8],
    [27.8, 47.8],
    [27.8, 51.2],
    [26.8, 51.2],
  ] as const;

  it('keeps the targets inside it, within the countries when there are any', () => {
    const inside = grandTourTargets(pool, { ...request, polygon });
    expect(inside.length).toBeGreaterThan(0);
    for (const airport of inside) expect(airport.longitude).toBeLessThan(27.8);
    expect(grandTourTargets(pool, { ...request, countries: [], polygon })).toEqual(inside);
    expect(grandTourTargets(pool, { ...request, countries: ['PL'], polygon })).toEqual([]);
  });

  it('needs countries or an area of three corners at least', () => {
    expect(grandTourTargets(pool, { ...request, countries: [] })).toEqual([]);
    expect(
      grandTourTargets(pool, { ...request, countries: [], polygon: polygon.slice(0, 2) }),
    ).toEqual([]);
  });
});

describe('a grand tour that clears customs', () => {
  // Over the Polish border from a Ukrainian strip: Lviv (UKLL) and
  // Rzeszów (EPRZ) are airports of entry in the shipped lists.
  const border: GeneratorAirport[] = [
    field('UAX1', 49.9, 24.3),
    field('UKLL', 49.81, 23.96),
    field('EPRZ', 50.11, 22.02, { isoCountry: 'PL', isoRegion: 'PL-18' }),
    field('EPX1', 50.3, 21.9, { isoCountry: 'PL', isoRegion: 'PL-18' }),
  ];
  const across: GrandTourRequest = {
    ...request,
    countries: [],
    start: 'UAX1',
    polygon: [
      [21.8, 50.2],
      [22.0, 50.2],
      [22.0, 50.4],
      [21.8, 50.4],
    ],
  };
  const at = new Date('2027-06-15T10:00:00Z');

  it('puts in an airport of entry on each side of the border', () => {
    const plan = planGrandTour(border, { ...across, clearCustoms: true }, new Set(), undefined, at);
    const stops = plan.stages.flatMap((stage) => stage.stops);
    expect(stops.map((stop) => stop.ident)).toEqual(['UAX1', 'UKLL', 'EPRZ', 'EPX1']);
    expect(stops.filter((stop) => stop.customs === true).map((stop) => stop.ident)).toEqual([
      'UKLL',
      'EPRZ',
    ]);
    expect(plan.customsStops).toBe(2);
    expect(plan.connectors).toBe(2);
    expect(plan.targets).toEqual(['EPX1']);
  });

  it('flies straight across without the rule', () => {
    const plan = planGrandTour(border, across, new Set(), undefined, at);
    expect(plan.stages.flatMap((stage) => stage.stops.map((stop) => stop.ident))).toEqual([
      'UAX1',
      'EPX1',
    ]);
    expect(plan.customsStops).toBe(0);
  });
});
