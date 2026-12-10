import { describe, expect, it } from 'vitest';
import { AircraftClassId, AircraftClasses, SceneryValue } from '../generator.constants';
import { WarningCode, type GeneratorAirport } from '../generator-types';
import { buildRoute, routeContext, sceneryValue } from '../route-builder';
import { LnmRunwayType } from '../../aircraft/runway-need';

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

const a = field('A', 49, 30);
const b = field('B', 49.5, 30); // 30 NM north of A
const near = field('N', 49.6, 30.1);
const far = field('F', 53, 30); // 240 NM north of A
const strip = field('S', 49.2, 30, { runways: [{ lengthMeters: 300, surface: 'grass' }] });

const context = routeContext({
  aircraft: AircraftClasses[AircraftClassId.lightPiston],
  plannedAt: new Date('2027-06-15T06:00:00Z'),
  chosen: ['A'],
  alternatePool: [a, b, near, far],
});
const codes = (route: GeneratorAirport[]) => buildRoute(route, context).warnings;

describe('route builder', () => {
  it('makes a leg as long as the way through its waypoints', () => {
    const loop = buildRoute([a, a], context, [[{ latitude: 49.5, longitude: 30 }]]);
    expect(loop.legs[0]?.distanceNm).toBeCloseTo(60, 0);
    expect(loop.totalNm).toBeCloseTo(60, 0);
    expect(buildRoute([a, a], context).legs[0]?.distanceNm).toBe(0);
    expect(loop.legs[0]?.minutes).toBeGreaterThan(
      buildRoute([a, a], context).legs[0]?.minutes ?? 0,
    );
  });

  it('values custom scenery above Gateway 3D, and both above none', () => {
    expect(sceneryValue({ installedScenery: true, gateway3d: true })).toBe(SceneryValue.installed);
    expect(sceneryValue({ installedScenery: false, gateway3d: true })).toBe(SceneryValue.gateway3d);
    expect(sceneryValue({ installedScenery: false })).toBe(SceneryValue.none);
    expect(SceneryValue.installed).toBeGreaterThan(SceneryValue.gateway3d);
  });

  it('works out legs, times and alternates for any list of airports', () => {
    const route = buildRoute([a, far, a], context);
    expect(route.legs.map((leg) => [leg.from, leg.to])).toEqual([
      ['A', 'F'],
      ['F', 'A'],
    ]);
    expect(Math.round(route.totalNm)).toBe(480);
    expect((route.legs[1]?.departAt ?? '') > (route.legs[0]?.arriveAt ?? '')).toBe(true);
    expect(buildRoute([a, b], context).legs[0]?.alternates.map((alt) => alt.ident)).toEqual(['N']);
  });

  it('warns of legs longer than the class flies; a piston hops fields without a shortest leg', () => {
    expect(codes([a, far])).toContainEqual({ code: WarningCode.legTooLong, leg: 0, limitNm: 150 });
    expect(codes([a, b]).map((warning) => warning.code)).not.toContain(WarningCode.legTooShort);
    const turboprop = routeContext({
      aircraft: AircraftClasses[AircraftClassId.turboprop],
      plannedAt: new Date('2027-06-15T06:00:00Z'),
      alternatePool: [],
    });
    expect(buildRoute([a, b], turboprop).warnings.map((warning) => warning.code)).toContain(
      WarningCode.legTooShort,
    );
  });

  it("checks runways only against the pilot's Little Navmap aircraft, and says why", () => {
    expect(codes([a, strip, far]).map((warning) => warning.code)).not.toContain(
      WarningCode.unsuitableAirport,
    );
    const archer = routeContext({
      aircraft: AircraftClasses[AircraftClassId.lightPiston],
      plannedAt: new Date('2027-06-15T06:00:00Z'),
      alternatePool: [],
      runwayNeed: { name: 'Archer', minRunwayMeters: 500, runwayType: LnmRunwayType.soft },
    });
    expect(buildRoute([a, strip, far], archer).warnings).toContainEqual({
      code: WarningCode.unsuitableAirport,
      ident: 'S',
      longestMeters: 300,
      needMeters: 500,
      runwayType: LnmRunwayType.soft,
      aircraftName: 'Archer',
    });
  });

  it('names a field X-Plane does not have, and nothing else about it', () => {
    const missing = field('M', 49.3, 30, { notInXPlane: true, runways: [], closed: true });
    const warnings = buildRoute([a, missing, b], context).warnings.filter(
      (warning) => warning.ident === 'M',
    );
    expect(warnings).toEqual([{ code: WarningCode.notInXPlane, ident: 'M' }]);
  });

  it('marks a route through closed airspace as simulation-only, first and once', () => {
    expect(codes([a, b, a])[0]).toEqual({ code: WarningCode.simulationOnly, ident: 'UA' });
    expect(codes([a, b, a]).filter((w) => w.code === WarningCode.simulationOnly)).toHaveLength(1);
    const polish = [
      field('P', 50, 20, { isoCountry: 'PL' }),
      field('Q', 50.8, 20, { isoCountry: 'PL' }),
    ];
    expect(codes(polish).map((w) => w.code)).not.toContain(WarningCode.simulationOnly);
  });

  it('weighs the score parts as the user asks, and leaves a part out at 0', () => {
    const options = {
      aircraft: AircraftClasses[AircraftClassId.lightPiston],
      plannedAt: new Date('2027-06-15T06:00:00Z'),
      chosen: ['A'],
      alternatePool: [a, b, near, far],
    };
    const route = [a, b, near, a];
    const balanced = buildRoute(route, routeContext(options)).score;
    const onlyScenery = buildRoute(
      route,
      routeContext({
        ...options,
        scoreWeights: {
          legFit: 0,
          variety: 0,
          gaSuitability: 0,
          alternates: 0,
          spread: 0,
          daylight: 0,
        },
      }),
    ).score;
    // The parts stay as they are; only the total follows the weights.
    expect(onlyScenery.legFit).toBe(balanced.legFit);
    expect(onlyScenery.total).toBe(onlyScenery.scenery);
    const allOff = buildRoute(
      route,
      routeContext({
        ...options,
        scoreWeights: {
          legFit: 0,
          variety: 0,
          scenery: 0,
          gaSuitability: 0,
          alternates: 0,
          spread: 0,
          daylight: 0,
        },
      }),
    ).score;
    expect(allOff.total).toBe(0);
  });
});

describe('alternates of a border leg that clears customs', () => {
  const from = field('EPRZ', 50.11, 22.02, { isoCountry: 'PL' });
  const to = field('UA-0002', 49.9, 24.2);
  const close = field('UA-0001', 49.95, 24.25);
  const entry = field('UKLL', 49.81, 23.96);
  const options = {
    aircraft: AircraftClasses[AircraftClassId.lightPiston],
    plannedAt: new Date('2027-06-15T06:00:00Z'),
    alternatePool: [from, to, close, entry],
    alternatesPerLeg: 1,
  };
  const alternates = (customs: boolean) =>
    buildRoute([from, to], routeContext({ ...options, customs })).legs[0]?.alternates.map(
      (alternate) => alternate.ident,
    );

  it('puts airports of entry first, so a diversion can still clear customs', () => {
    expect(alternates(false)).toEqual(['UA-0001']);
    expect(alternates(true)).toEqual(['UKLL']);
  });
});
