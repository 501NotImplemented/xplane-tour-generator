/**
 * The tour's rules checked while the leg is flown (plan, section 22.1,
 * item 2, "a live check of them during the flight"): the same checks as
 * after landing, run on the flight so far. A rule that can break in the
 * air shows passing or broken now; the ones only a landing decides
 * (waypoints, touchdown rate, customs…) are checked after landing; route
 * and flight rules are only shown, as after landing.
 */
import { checkExtendedRules } from '../flight/leg-rules';
import { RuleOutcome, ValidationRule } from '../flight/flight.constants';
import type { FlightRecord } from '../flight/flight-types';
import type { Tour } from '../tour/tour-types';

export const LiveRuleState = {
  passing: 'passing',
  broken: 'broken',
  /** Decided by the landing: checked when the flight ends. */
  afterLanding: 'after-landing',
  /** Not verifiable from a track (route string, flight rules): shown only. */
  shown: 'shown',
} as const;
export type LiveRuleState = (typeof LiveRuleState)[keyof typeof LiveRuleState];

export interface LiveRule {
  readonly rule: ValidationRule;
  readonly state: LiveRuleState;
  /** What the rule is about, as after landing ("12 min of 90", "FL085"). */
  readonly detail: string | null;
}

/** Rules a flight can break before it lands: their outcome so far is the outcome. */
const InFlight = new Set<ValidationRule>([
  ValidationRule.altitudeBand,
  ValidationRule.speedLimit,
  ValidationRule.departureWindow,
  ValidationRule.validity,
  ValidationRule.allowedAircraft,
]);
const ShownOnly = new Set<ValidationRule>([ValidationRule.routeString, ValidationRule.flightRules]);
const SecondsPerMinute = 60;

/** The rules of the leg (and the tour) for the flight so far. */
export function liveRules(flight: FlightRecord, tour: Tour, legIndex: number): LiveRule[] {
  const limit = tour.legs[legIndex]?.rules?.timeLimitMinutes;
  return checkExtendedRules(flight, tour, legIndex).map((result): LiveRule => {
    if (result.rule === ValidationRule.timeLimit && limit !== undefined) {
      // In the air the clock still runs: broken only once the limit is past.
      const flown = Math.round(flight.airborneSeconds / SecondsPerMinute);
      return {
        rule: result.rule,
        state: flown > limit ? LiveRuleState.broken : LiveRuleState.passing,
        detail: `${flown} / ${limit} min`,
      };
    }
    if (ShownOnly.has(result.rule)) {
      return { rule: result.rule, state: LiveRuleState.shown, detail: result.detail };
    }
    if (InFlight.has(result.rule) && result.outcome !== RuleOutcome.notVerifiable) {
      return {
        rule: result.rule,
        state: result.outcome === RuleOutcome.fail ? LiveRuleState.broken : LiveRuleState.passing,
        detail: result.detail,
      };
    }
    return { rule: result.rule, state: LiveRuleState.afterLanding, detail: null };
  });
}
