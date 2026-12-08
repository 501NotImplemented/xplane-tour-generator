import { describe, expect, it } from 'vitest';
import {
  FlightEndReason,
  FlightEventKind,
  FlightFormat,
  ValidationRule,
} from '../../flight/flight.constants';
import type { FlightRecord, TrackPoint } from '../../flight/flight-types';
import { DiversionCredit, FlightRules, LegOrder, TourStatus } from '../../tour/tour.constants';
import type { LegRules, Tour, TourLeg } from '../../tour/tour-types';
import { LiveRuleState, liveRules } from '../companion-rules';

// A leg due north, 60 NM, flown halfway so far.
const A = { ident: 'AAAA', latitude: 50, longitude: 8 };
const B = { ident: 'BBBB', latitude: 51, longitude: 8 };
const SoFarSeconds = 900;

function tour(rules: LegRules): Tour {
  const leg = { from: A.ident, to: B.ident, alternates: [], waypoints: [], rules };
  return {
    id: '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d',
    name: 'Live rules',
    stops: [A, B],
    legs: [leg as unknown as TourLeg],
    rules: {
      legOrder: LegOrder.inOrder,
      fullStop: true,
      diversion: { allowed: true, credit: DiversionCredit.completed },
      teleportDetection: true,
      flightRules: FlightRules.vfr,
      validity: null,
      allowedAircraft: null,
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

function soFar(altitude: (second: number) => number, airborneSeconds = SoFarSeconds): FlightRecord {
  const track: TrackPoint[] = [];
  for (let second = 0; second <= SoFarSeconds; second += 1) {
    const latitude = A.latitude + (second / (2 * SoFarSeconds)) * (B.latitude - A.latitude);
    track.push([
      second,
      latitude,
      A.longitude,
      altitude(second),
      120,
      0,
      second === 0 ? 1 : 0,
      120,
    ]);
  }
  return {
    format: FlightFormat.name,
    formatVersion: FlightFormat.version,
    id: 'live',
    startedAt: '2027-06-15T07:00:00.000Z',
    endedAt: '2027-06-15T07:15:00.000Z',
    endReason: FlightEndReason.aborted,
    startedAirborne: false,
    aircraft: { icao: 'C172', tailNumber: 'N1', relativePath: 'x.acf', maxWeightKg: 1157 },
    departure: { ...A, ident: null, name: null },
    arrival: null,
    takeoffs: 1,
    touchdowns: 0,
    airborneSeconds,
    distanceNm: 30,
    maxAltitudeFeet: 5000,
    events: [{ kind: FlightEventKind.takeoff, at: 0 }],
    track,
    validation: null,
    application: 'test',
  };
}

const rules: LegRules = {
  altitudeBand: { minFeet: 4000, maxFeet: 6000 },
  timeLimitMinutes: 20,
  maxTouchdownFpm: 300,
  routeString: 'DCT',
};

describe('the rules checked while the leg is flown', () => {
  it('passes what can break in the air, and leaves the landing rules for after landing', () => {
    expect(
      liveRules(
        soFar(() => 5000),
        tour(rules),
        0,
      ),
    ).toEqual([
      { rule: ValidationRule.altitudeBand, state: LiveRuleState.passing, detail: null },
      { rule: ValidationRule.timeLimit, state: LiveRuleState.passing, detail: '15 / 20 min' },
      { rule: ValidationRule.touchdownRate, state: LiveRuleState.afterLanding, detail: null },
      { rule: ValidationRule.routeString, state: LiveRuleState.shown, detail: 'DCT' },
      { rule: ValidationRule.flightRules, state: LiveRuleState.shown, detail: 'vfr' },
    ]);
  });

  it('shows a rule broken as soon as the flight breaks it', () => {
    const high = soFar((second) => (second > 400 && second < 600 ? 9000 : 5000), 1500);
    const found = liveRules(high, tour(rules), 0);
    expect(found.find((rule) => rule.rule === ValidationRule.altitudeBand)).toMatchObject({
      state: LiveRuleState.broken,
      detail: '9000 ft',
    });
    expect(found.find((rule) => rule.rule === ValidationRule.timeLimit)).toMatchObject({
      state: LiveRuleState.broken,
      detail: '25 / 20 min',
    });
  });
});
