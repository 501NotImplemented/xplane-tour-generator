import { describe, expect, it } from 'vitest';
import { LegOrder, TourStatus } from '../../tour/tour.constants';
import type { Tour, TourLeg } from '../../tour/tour-types';
import {
  Evidence,
  FlightEndReason,
  FlightEventKind,
  FlightFormat,
  LegOutcome,
  RuleOutcome,
  ValidationRule,
} from '../flight.constants';
import type { FlightEvent, FlightRecord } from '../flight-types';
import {
  keepProgress,
  legProgressOf,
  matchLeg,
  openLegs,
  recordLegResult,
  selfReportedLeg,
  startTour,
  validateLeg,
} from '../leg-validation';

const A = { ident: 'AAAA', latitude: 50, longitude: 8.6 };
const B = { ident: 'BBBB', latitude: 50.5, longitude: 8.6 };
const C = { ident: 'CCCC', latitude: 51, longitude: 8.6 };
const Alternate = { ident: 'ALT1', latitude: 50.45, longitude: 8.9 };
const Now = new Date('2027-06-15T12:00:00Z');

const leg = (from: typeof A, to: typeof A, alternates: (typeof A)[] = []) =>
  ({
    from: from.ident,
    to: to.ident,
    alternates,
    waypoints: [],
    rules: null,
  }) as unknown as TourLeg;

function tour(changes: Partial<Tour['rules']> = {}): Tour {
  return {
    id: '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d',
    name: 'Test tour',
    stops: [A, B, C],
    legs: [leg(A, B, [Alternate]), leg(B, C)],
    rules: {
      legOrder: LegOrder.inOrder,
      diversion: { allowed: true, credit: 'completed' },
      teleportDetection: true,
      flightRules: 'any',
      validity: null,
      allowedAircraft: null,
      ...changes,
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

const place = (point: { latitude: number; longitude: number }) => ({
  latitude: point.latitude + 0.01,
  longitude: point.longitude,
  ident: null,
  name: null,
});

function flight(
  from: typeof A | null,
  to: typeof A | null,
  extra: Partial<FlightRecord> = {},
): FlightRecord {
  return {
    format: FlightFormat.name,
    formatVersion: FlightFormat.version,
    id: '11111111-1111-4111-8111-111111111111',
    startedAt: '2027-06-15T07:00:00.000Z',
    endedAt: '2027-06-15T08:00:00.000Z',
    endReason: FlightEndReason.fullStop,
    startedAirborne: from === null,
    aircraft: null,
    departure: place(from ?? { latitude: 0, longitude: 0 }),
    arrival: to === null ? null : place(to),
    takeoffs: from === null ? 0 : 1,
    touchdowns: 1,
    airborneSeconds: 1800,
    distanceNm: 30,
    maxAltitudeFeet: 3000,
    events: [],
    track: [],
    validation: null,
    application: 'test',
    ...extra,
  };
}

const outcomes = (result: ReturnType<typeof validateLeg>) =>
  Object.fromEntries(result.rules.map((rule) => [rule.rule, rule.outcome]));

describe('leg validation', () => {
  it('completes a leg flown from its departure to a full stop at its destination', () => {
    const result = validateLeg(flight(A, B), tour(), 0);
    expect(result.outcome).toBe(LegOutcome.completed);
    expect(result.rules.every((rule) => rule.outcome === RuleOutcome.pass)).toBe(true);
    expect(result.rules.map((rule) => rule.rule)).toEqual([
      ValidationRule.departure,
      ValidationRule.destination,
      ValidationRule.fullStop,
      ValidationRule.legOrder,
      ValidationRule.teleport,
      ValidationRule.pause,
      ValidationRule.timeAcceleration,
      ValidationRule.replay,
    ]);
  });

  it('credits a full stop at a listed alternate as a diversion, when the tour allows it', () => {
    expect(validateLeg(flight(A, Alternate), tour(), 0)).toMatchObject({
      outcome: LegOutcome.diversion,
      diversionTo: 'ALT1',
    });
    const strict = tour({ diversion: { allowed: false, credit: 'completed' } });
    const result = validateLeg(flight(A, Alternate), strict, 0);
    expect(result.outcome).toBe(LegOutcome.failed);
    expect(outcomes(result)[ValidationRule.destination]).toBe(RuleOutcome.fail);
  });

  it('fails a touch-and-go ending, a flight started in the air, and a teleport', () => {
    const noStop = validateLeg(
      flight(A, B, { endReason: FlightEndReason.disconnected }),
      tour(),
      0,
    );
    expect(outcomes(noStop)[ValidationRule.fullStop]).toBe(RuleOutcome.fail);
    expect(outcomes(validateLeg(flight(null, B), tour(), 0))[ValidationRule.departure]).toBe(
      RuleOutcome.fail,
    );
    const jump: FlightEvent = { kind: FlightEventKind.teleport, at: 60, distanceNm: 40 };
    const teleported = flight(A, B, { events: [jump] });
    expect(validateLeg(teleported, tour(), 0).outcome).toBe(LegOutcome.failed);
    const lenient = validateLeg(teleported, tour({ teleportDetection: false }), 0);
    expect(lenient.outcome).toBe(LegOutcome.completed);
    expect(outcomes(lenient)[ValidationRule.teleport]).toBe(RuleOutcome.noted);
  });

  it('notes pause and time acceleration without failing the leg', () => {
    const result = validateLeg(
      flight(A, B, {
        events: [
          { kind: FlightEventKind.pause, at: 100, seconds: 120 },
          { kind: FlightEventKind.timeAcceleration, at: 300, seconds: 600, rate: 4 },
        ],
      }),
      tour(),
      0,
    );
    expect(result.outcome).toBe(LegOutcome.completed);
    expect(result.rules.find((rule) => rule.rule === ValidationRule.pause)).toMatchObject({
      outcome: RuleOutcome.noted,
      detail: '120 s',
    });
  });
});

describe('leg matching', () => {
  it('matches the next leg, another open leg out of order, or nothing', () => {
    expect(matchLeg(flight(A, B), tour())).toBe(0);
    const outOfOrder = matchLeg(flight(B, C), tour());
    expect(outOfOrder).toBe(1);
    expect(outcomes(validateLeg(flight(B, C), tour(), 1))[ValidationRule.legOrder]).toBe(
      RuleOutcome.fail,
    );
    expect(matchLeg(flight(C, A), tour())).toBeUndefined();
    expect(matchLeg(flight(null, B), tour())).toBe(0);
    expect(matchLeg(flight(null, A), tour())).toBeUndefined();
  });

  it('in any order, picks the open leg the flight departed from', () => {
    const anyOrder = tour({ legOrder: LegOrder.anyOrder });
    expect(matchLeg(flight(B, C), anyOrder)).toBe(1);
    expect(outcomes(validateLeg(flight(B, C), anyOrder, 1))[ValidationRule.legOrder]).toBe(
      RuleOutcome.pass,
    );
  });
});

describe('tour progress', () => {
  it('keeps each leg’s best result and completes the tour', () => {
    let current = startTour(tour(), Now);
    expect(current.progress).toMatchObject({ status: TourStatus.inProgress });
    const record = (outcome: LegOutcome, index: number) => {
      const result = { ...validateLeg(flight(A, B), current, 0), outcome, legIndex: index };
      const from = index === 0 ? 'AAAA' : 'BBBB';
      const to = index === 0 ? 'BBBB' : 'CCCC';
      current = recordLegResult(
        current,
        { ...legProgressOf({ ...result, from, to }, 'f', Now.toISOString()) },
        Now,
      );
    };
    record(LegOutcome.diversion, 0);
    expect(current.progress.completedLegs).toEqual([0]);
    expect(openLegs(current)).toEqual([1]);
    record(LegOutcome.failed, 0);
    expect(current.progress.legs[0]?.outcome).toBe(LegOutcome.diversion);
    record(LegOutcome.completed, 0);
    expect(current.progress.legs[0]?.outcome).toBe(LegOutcome.completed);

    current = recordLegResult(current, selfReportedLeg(current, 1, Now), Now);
    expect(current.progress).toMatchObject({
      status: TourStatus.completed,
      completedLegs: [0, 1],
      completedAt: Now.toISOString(),
    });
    expect(current.progress.legs[1]?.evidence).toBe(Evidence.selfReported);
  });

  it('drops results of legs whose airports an edit changed', () => {
    const flown = recordLegResult(tour(), selfReportedLeg(tour(), 0, Now), Now);
    const edited = keepProgress(flown.progress, [leg(A, C), leg(C, B)], Now);
    expect(edited).toMatchObject({ completedLegs: [], legs: [], status: TourStatus.inProgress });
    expect(keepProgress(flown.progress, flown.legs, Now).completedLegs).toEqual([0]);
  });
});
