import { describe, expect, it } from 'vitest';
import { DiversionCredit, FlightRules, LegOrder, TourStatus } from '../../tour/tour.constants';
import type { LegRules, Tour, TourLeg, TourRules, TourWaypoint } from '../../tour/tour-types';
import {
  FlightEndReason,
  FlightEventKind,
  FlightFormat,
  LegOutcome,
  RuleOutcome,
  ValidationRule,
} from '../flight.constants';
import type { FlightEvent, FlightRecord, TrackPoint } from '../flight-types';
import { checkExtendedRules } from '../leg-rules';
import { validateLeg } from '../leg-validation';

// A leg due north, 60 NM: A at 50°N, B at 51°N.
const A = { ident: 'AAAA', latitude: 50, longitude: 8 };
const B = { ident: 'BBBB', latitude: 51, longitude: 8 };
const Alternate = { ident: 'ALT1', latitude: 50.95, longitude: 8.2 };
const FlightSeconds = 1800;

function tour(
  legRules: LegRules | null,
  rules: Partial<TourRules> = {},
  waypoints: TourWaypoint[] = [],
): Tour {
  const leg = {
    from: A.ident,
    to: B.ident,
    alternates: [Alternate],
    waypoints,
    rules: legRules,
  } as unknown as TourLeg;
  return {
    id: '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d',
    name: 'Rules tour',
    stops: [A, B],
    legs: [leg],
    rules: {
      legOrder: LegOrder.inOrder,
      fullStop: true,
      diversion: { allowed: true, credit: DiversionCredit.completed },
      teleportDetection: true,
      flightRules: FlightRules.any,
      validity: null,
      allowedAircraft: null,
      ...rules,
    },
    progress: {
      status: TourStatus.planned,
      completedLegs: [],
      legs: [],
      startedAt: null,
      completedAt: null,
    },
  } as unknown as Tour;
}

/**
 * One point a second from A to B; `altitude` and `ias` by the fraction of
 * the way flown.
 */
function track(
  altitude: (fraction: number) => number = () => 5000,
  ias: (fraction: number) => number | undefined = () => 120,
): TrackPoint[] {
  const points: TrackPoint[] = [];
  for (let second = 0; second <= FlightSeconds; second += 1) {
    const fraction = second / FlightSeconds;
    const onGround = second === 0 || second === FlightSeconds ? 1 : 0;
    const speed = ias(fraction);
    const base = [
      second,
      A.latitude + fraction * (B.latitude - A.latitude),
      A.longitude,
      altitude(fraction),
      speed ?? 0,
      0,
      onGround,
    ] as const;
    points.push(speed === undefined ? base : [...base, speed]);
  }
  return points;
}

const Takeoff: FlightEvent = { kind: FlightEventKind.takeoff, at: 0 };
const touchdown = (sinkRateFpm?: number): FlightEvent => ({
  kind: FlightEventKind.touchdown,
  at: FlightSeconds,
  ...(sinkRateFpm === undefined ? {} : { sinkRateFpm }),
});

function flight(extra: Partial<FlightRecord> = {}, to: typeof A = B): FlightRecord {
  return {
    format: FlightFormat.name,
    formatVersion: FlightFormat.version,
    id: '11111111-1111-4111-8111-111111111111',
    startedAt: '2027-06-15T07:00:00.000Z',
    endedAt: '2027-06-15T07:30:00.000Z',
    endReason: FlightEndReason.fullStop,
    startedAirborne: false,
    aircraft: { icao: 'C172', tailNumber: 'N1', relativePath: 'x.acf', maxWeightKg: 1157 },
    departure: { ...A, ident: null, name: null },
    arrival: { latitude: to.latitude, longitude: to.longitude, ident: null, name: null },
    takeoffs: 1,
    touchdowns: 1,
    airborneSeconds: FlightSeconds,
    distanceNm: 60,
    maxAltitudeFeet: 5000,
    events: [Takeoff, touchdown(300)],
    track: track(),
    validation: null,
    application: 'test',
    ...extra,
  };
}

const result = (rules: ReturnType<typeof checkExtendedRules>, name: ValidationRule) =>
  rules.find((rule) => rule.rule === name);

describe('extended leg rules', () => {
  it('checks nothing when the tour and the leg set no rules', () => {
    expect(checkExtendedRules(flight(), tour(null), 0)).toEqual([]);
  });

  it('fails a cruise out of the altitude band and names the segment', () => {
    const band = tour({ altitudeBand: { minFeet: 4000, maxFeet: 6000 } });
    expect(
      result(checkExtendedRules(flight(), band, 0), ValidationRule.altitudeBand)?.outcome,
    ).toBe(RuleOutcome.pass);
    // Climbs to 9,000 ft between 40 % and 60 % of the way.
    const high = flight({ track: track((f) => (f > 0.4 && f < 0.6 ? 9000 : 5000)) });
    const broken = result(checkExtendedRules(high, band, 0), ValidationRule.altitudeBand);
    expect(broken).toMatchObject({ outcome: RuleOutcome.fail, detail: '9000 ft' });
    expect(broken?.segment?.fromSeconds).toBeCloseTo(0.4 * FlightSeconds, -1);
    expect(broken?.segment?.toSeconds).toBeCloseTo(0.6 * FlightSeconds, -1);
    const leg = validateLeg(high, band, 0);
    expect(leg.outcome).toBe(LegOutcome.failed);
  });

  it('ignores climb and descent near the airports, and short blips', () => {
    const band = tour({ altitudeBand: { minFeet: 4000, maxFeet: null } });
    // Low over the first and last 5 NM (of 60), and a 5-second dip mid-way.
    const climbing = flight({
      track: track((f) =>
        f < 0.08 || f > 0.92 ? 1000 : Math.abs(f - 0.5) < 2 / FlightSeconds ? 2000 : 5000,
      ),
    });
    expect(
      result(checkExtendedRules(climbing, band, 0), ValidationRule.altitudeBand)?.outcome,
    ).toBe(RuleOutcome.pass);
  });

  it('checks indicated airspeed below a level; old flights without it are not verifiable', () => {
    const limit = tour({ speedLimit: { maxKts: 100, belowFeet: 10000 } });
    const fast = result(checkExtendedRules(flight(), limit, 0), ValidationRule.speedLimit);
    expect(fast).toMatchObject({ outcome: RuleOutcome.fail, detail: '120 kt' });
    const slow = flight({ track: track(undefined, () => 95) });
    expect(result(checkExtendedRules(slow, limit, 0), ValidationRule.speedLimit)?.outcome).toBe(
      RuleOutcome.pass,
    );
    const old = flight({ track: track(undefined, () => undefined) });
    expect(result(checkExtendedRules(old, limit, 0), ValidationRule.speedLimit)?.outcome).toBe(
      RuleOutcome.notVerifiable,
    );
  });

  it('checks the departure window, the time limit and the touchdown rate', () => {
    const rules = tour({
      departureWindow: { from: '06:00', to: '08:00' },
      timeLimitMinutes: 25,
      maxTouchdownFpm: 400,
    });
    const checked = checkExtendedRules(flight(), rules, 0);
    expect(result(checked, ValidationRule.departureWindow)).toMatchObject({
      outcome: RuleOutcome.pass,
      detail: '07:00Z',
    });
    expect(result(checked, ValidationRule.timeLimit)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: '30 min',
      segment: { fromSeconds: 1500, toSeconds: FlightSeconds },
    });
    expect(result(checked, ValidationRule.touchdownRate)?.outcome).toBe(RuleOutcome.pass);
    const hard = flight({ events: [Takeoff, touchdown(650)] });
    expect(result(checkExtendedRules(hard, rules, 0), ValidationRule.touchdownRate)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: '650 fpm',
    });
    const overnight = tour({ departureWindow: { from: '22:00', to: '02:00' } });
    const late = flight({ startedAt: '2027-06-15T01:30:00.000Z' });
    expect(
      result(checkExtendedRules(late, overnight, 0), ValidationRule.departureWindow)?.outcome,
    ).toBe(RuleOutcome.pass);
    expect(
      result(checkExtendedRules(flight(), overnight, 0), ValidationRule.departureWindow)?.outcome,
    ).toBe(RuleOutcome.fail);
  });

  it('checks required waypoints by their radius', () => {
    const passed = { ident: 'MID', name: null, latitude: 50.5, longitude: 8.02, radiusNm: 2 };
    const missed = { ident: null, name: 'Castle', latitude: 50.5, longitude: 8.5, radiusNm: null };
    const checked = checkExtendedRules(flight(), tour(null, {}, [passed, missed]), 0);
    expect(result(checked, ValidationRule.waypoints)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: 'Castle',
    });
  });

  describe('touch and go', () => {
    // MID lies on the course, halfway; FAR is off it.
    const mid = { ident: 'MIDD', name: 'Mid', latitude: 50.5, longitude: 8, radiusNm: null };
    const far = { ident: 'FARR', name: 'Far', latitude: 50.5, longitude: 9, radiusNm: null };
    const atMid: FlightEvent = {
      kind: FlightEventKind.touchdown,
      at: FlightSeconds / 2,
      latitude: 50.5,
      longitude: 8.01,
    };
    const last: FlightEvent = { kind: FlightEventKind.touchdown, at: FlightSeconds };

    it('passes with a touchdown near the airport before the landing', () => {
      const checked = checkExtendedRules(
        flight({ events: [Takeoff, atMid, last] }),
        tour(null, {}, [{ ...mid, action: 'touch-and-go' as const }]),
        0,
      );
      expect(result(checked, ValidationRule.touchAndGo)?.outcome).toBe(RuleOutcome.pass);
      // A touch and go is not a waypoint to pass as well.
      expect(result(checked, ValidationRule.waypoints)).toBeUndefined();
    });

    it('fails without one, naming the airport; overflying is not enough', () => {
      const checked = checkExtendedRules(
        flight({ events: [Takeoff, last] }),
        tour(null, {}, [{ ...mid, action: 'touch-and-go' as const }]),
        0,
      );
      expect(result(checked, ValidationRule.touchAndGo)).toMatchObject({
        outcome: RuleOutcome.fail,
        detail: 'MIDD',
      });
    });

    it('does not count the landing that ends the leg', () => {
      const atEnd: FlightEvent = { ...last, latitude: 50.5, longitude: 8 };
      const checked = checkExtendedRules(
        flight({ events: [Takeoff, atEnd] }),
        tour(null, {}, [{ ...mid, action: 'touch-and-go' as const }]),
        0,
      );
      expect(result(checked, ValidationRule.touchAndGo)?.outcome).toBe(RuleOutcome.fail);
    });

    it('takes the place from the track for touchdowns recorded without one', () => {
      const checked = checkExtendedRules(
        flight({ events: [Takeoff, { kind: FlightEventKind.touchdown, at: 900 }, last] }),
        tour(null, {}, [
          { ...mid, action: 'touch-and-go' as const },
          { ...far, action: 'touch-and-go' as const },
        ]),
        0,
      );
      expect(result(checked, ValidationRule.touchAndGo)).toMatchObject({
        outcome: RuleOutcome.fail,
        detail: 'FARR',
      });
    });
  });

  describe('low pass', () => {
    // Halfway, on the course, field at 300 ft.
    const field = {
      ident: 'MIDD',
      name: 'Mid',
      latitude: 50.5,
      longitude: 8,
      radiusNm: null,
      action: 'low-pass' as const,
      elevationFeet: 300,
    };
    const low = (height: number) => (fraction: number) =>
      Math.abs(fraction - 0.5) < 0.01 ? 300 + height : 5000;

    it('passes low over the field, fails when too high', () => {
      const passed = checkExtendedRules(
        flight({ track: track(low(400)) }),
        tour(null, {}, [field]),
        0,
      );
      expect(result(passed, ValidationRule.lowPass)?.outcome).toBe(RuleOutcome.pass);
      const high = checkExtendedRules(
        flight({ track: track(low(800)) }),
        tour(null, {}, [field]),
        0,
      );
      expect(result(high, ValidationRule.lowPass)).toMatchObject({
        outcome: RuleOutcome.fail,
        detail: 'MIDD',
      });
      // Neither a waypoint to pass nor a touch and go.
      expect(result(passed, ValidationRule.waypoints)).toBeUndefined();
      expect(result(passed, ValidationRule.touchAndGo)).toBeUndefined();
    });

    it('cannot be judged without the field elevation', () => {
      const withoutElevation = {
        ident: field.ident,
        name: field.name,
        latitude: field.latitude,
        longitude: field.longitude,
        radiusNm: null,
        action: field.action,
      };
      const checked = checkExtendedRules(
        flight({ track: track(low(400)) }),
        tour(null, {}, [withoutElevation]),
        0,
      );
      expect(result(checked, ValidationRule.lowPass)?.outcome).toBe(RuleOutcome.notVerifiable);
    });
  });

  it('checks the tour validity and the allowed aircraft', () => {
    const checked = checkExtendedRules(
      flight(),
      tour(null, {
        validity: { from: '2027-06-01', to: '2027-06-15' },
        allowedAircraft: { categories: [], icaoTypes: ['c172', 'PA18'], maxMtowKg: null },
        flightRules: FlightRules.vfr,
      }),
      0,
    );
    expect(result(checked, ValidationRule.validity)?.outcome).toBe(RuleOutcome.pass);
    expect(result(checked, ValidationRule.allowedAircraft)?.outcome).toBe(RuleOutcome.pass);
    expect(result(checked, ValidationRule.flightRules)).toMatchObject({
      outcome: RuleOutcome.notVerifiable,
      detail: 'vfr',
    });
    const strict = checkExtendedRules(
      flight({ startedAt: '2027-06-16T07:00:00.000Z' }),
      tour(null, {
        validity: { from: null, to: '2027-06-15' },
        allowedAircraft: { categories: [], icaoTypes: [], maxMtowKg: 1000 },
      }),
      0,
    );
    expect(result(strict, ValidationRule.validity)?.outcome).toBe(RuleOutcome.fail);
    expect(result(strict, ValidationRule.allowedAircraft)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: '1157 kg',
    });
  });

  it('takes the diversion policy of the leg over the tour, and asks for a re-flight', () => {
    const refly = tour({ diversion: { allowed: true, credit: DiversionCredit.refly } });
    const diverted = validateLeg(flight({}, Alternate), refly, 0);
    expect(diverted.outcome).toBe(LegOutcome.failed);
    expect(diverted.rules.find((rule) => rule.rule === ValidationRule.diversion)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: DiversionCredit.refly,
    });
    const closed = tour({ diversion: { allowed: false, credit: DiversionCredit.completed } });
    expect(validateLeg(flight({}, Alternate), closed, 0).outcome).toBe(LegOutcome.failed);
    expect(validateLeg(flight({}, Alternate), tour(null), 0).outcome).toBe(LegOutcome.diversion);
  });
});

describe('IFR route and level in flight', () => {
  const route = (
    points: { ident: string; latitude: number; longitude?: number }[],
    cruiseFeet = 5000,
  ) => ({
    cycle: '2612',
    cruiseFeet,
    departureRunway: null,
    sid: null,
    points: points.map((point) => ({
      ...point,
      longitude: point.longitude ?? 8,
      region: 'ED',
      kind: 'fix',
      airway: 'L1',
    })),
    star: null,
    arrivalRunway: null,
    approach: null,
    routeString: 'MID1 L1 MID2',
    distanceNm: 60,
  });
  const ifrTour = (ifr: ReturnType<typeof route>, legRules: LegRules | null = null): Tour => {
    const base = tour(legRules, { flightRules: FlightRules.ifr });
    return { ...base, legs: [{ ...base.legs[0], ifr } as TourLeg] };
  };

  it('passes the route points in order and holds the level', () => {
    const checked = checkExtendedRules(
      flight(),
      ifrTour(
        route([
          { ident: 'MID1', latitude: 50.3 },
          { ident: 'MID2', latitude: 50.7 },
        ]),
      ),
      0,
    );
    expect(result(checked, ValidationRule.ifrRoute)?.outcome).toBe(RuleOutcome.pass);
    expect(result(checked, ValidationRule.ifrLevel)).toMatchObject({
      outcome: RuleOutcome.pass,
      detail: '5000 ft',
    });
  });

  it('names a point missed, where, and a level never held', () => {
    const checked = checkExtendedRules(
      flight(),
      ifrTour(
        route(
          [
            { ident: 'MID1', latitude: 50.3 },
            { ident: 'FAR1', latitude: 50.5, longitude: 9.5 } as {
              ident: string;
              latitude: number;
            },
            { ident: 'MID2', latitude: 50.7 },
          ],
          9000,
        ),
        { routeString: 'MID1 L1 MID2' },
      ),
      0,
    );
    const missed = result(checked, ValidationRule.ifrRoute);
    expect(missed?.outcome).toBe(RuleOutcome.fail);
    expect(missed?.detail).toBe('FAR1');
    expect(missed?.segment?.toSeconds).toBeGreaterThan(missed?.segment?.fromSeconds ?? 0);
    // The rule's route is the planned one: checked by its points.
    expect(result(checked, ValidationRule.routeString)?.outcome).toBe(RuleOutcome.fail);
    expect(result(checked, ValidationRule.ifrLevel)).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: '9000 ft / 5000 ft',
    });
  });

  it('checks nothing of the kind on a tour that is not IFR', () => {
    const base = tour(null);
    const vfr = {
      ...base,
      legs: [{ ...base.legs[0], ifr: route([{ ident: 'MID1', latitude: 50.3 }]) } as TourLeg],
    };
    const checked = checkExtendedRules(flight(), vfr, 0);
    expect(result(checked, ValidationRule.ifrRoute)).toBeUndefined();
    expect(result(checked, ValidationRule.ifrLevel)).toBeUndefined();
  });
});

describe('clear customs at the border', () => {
  const across = (from: string, fromCountry: string, to: string, toCountry: string): Tour => {
    const base = tour(null, { customs: true });
    return {
      ...base,
      stops: [
        { ...A, ident: from, isoCountry: fromCountry },
        { ...B, ident: to, isoCountry: toCountry },
      ],
    } as unknown as Tour;
  };
  const customsOf = (made: Tour, record: FlightRecord = flight({ track: track() })) =>
    checkExtendedRules(record, made, 0).find((result) => result.rule === ValidationRule.customs);

  it('passes a border leg between two airports of entry', () => {
    expect(customsOf(across('EPRZ', 'PL', 'UKLL', 'UA'))).toEqual({
      rule: ValidationRule.customs,
      outcome: RuleOutcome.pass,
      detail: 'UKLL',
    });
  });

  it('fails a border leg from an airport that is not one', () => {
    expect(customsOf(across('PL-0001', 'PL', 'UKLL', 'UA'))?.outcome).toBe(RuleOutcome.fail);
    expect(customsOf(across('EPRZ', 'PL', 'UA-0001', 'UA'))).toMatchObject({
      outcome: RuleOutcome.fail,
      detail: 'UA-0001',
    });
  });

  it('cannot judge a landing at an alternate no list names', () => {
    const diverted = flight({ track: track() }, { ...Alternate });
    expect(customsOf(across('EPRZ', 'PL', 'UKLL', 'UA'), diverted)?.outcome).toBe(
      RuleOutcome.notVerifiable,
    );
  });

  it('says nothing about a leg inside Schengen or one country, or with the rule off', () => {
    expect(customsOf(across('PL-0001', 'PL', 'LZ-0001', 'SK'))).toBeUndefined();
    expect(customsOf(across('UA-0002', 'UA', 'UA-0001', 'UA'))).toBeUndefined();
    const off = { ...across('PL-0001', 'PL', 'UKLL', 'UA'), rules: tour(null).rules } as Tour;
    expect(customsOf(off)).toBeUndefined();
  });
});
