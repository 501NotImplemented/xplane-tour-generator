/**
 * Texts of the recorder, the flights and the leg results (M7), kept apart
 * from the components so they can be tested without a browser.
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  DiversionCredit,
  FlightEndReason,
  LegOutcome,
  RecorderState,
  RuleOutcome,
  ValidationRule,
  Evidence,
  type FlightSummary,
  type LegProgress,
  type RecorderStatus,
  type RuleResult,
  type TourLeg,
} from '@xtour/core';

const SecondsPerMinute = 60;
const MinutesPerHour = 60;
const TimeLength = 'HH:MM'.length;
const TimeStart = 'YYYY-MM-DDT'.length;
const DateLength = 'YYYY-MM-DD'.length;
const MinuteDigits = 2;

const StateKeys: Readonly<Record<RecorderState, CommonKey>> = {
  [RecorderState.idle]: CommonKey.recorderIdle,
  [RecorderState.taxiOut]: CommonKey.recorderTaxiOut,
  [RecorderState.airborne]: CommonKey.recorderAirborne,
  [RecorderState.landingRoll]: CommonKey.recorderLandingRoll,
};

export function recorderText(status: RecorderStatus, t: TFunction): string {
  return status.enabled ? t(StateKeys[status.state]) : t(CommonKey.recorderOff);
}

/** "Flight since 07:12 UTC from EDFE, 12.4 NM so far." */
export function currentFlightText(status: RecorderStatus, t: TFunction): string | undefined {
  const current = status.current;
  if (current === null) return undefined;
  const values = {
    time: current.startedAt.slice(TimeStart, TimeStart + TimeLength),
    distance: current.distanceNm,
  };
  if (current.departure !== null) {
    return t(CommonKey.recorderCurrent, { ...values, departure: current.departure });
  }
  return current.startedAirborne
    ? t(CommonKey.recorderCurrent, { ...values, departure: t(CommonKey.recorderInTheAir) })
    : t(CommonKey.recorderCurrentUnnamed, values);
}

/** 5400 → "1 h 30 min"; 600 → "10 min". */
export function durationText(seconds: number): string {
  const minutes = Math.round(seconds / SecondsPerMinute);
  const hours = Math.floor(minutes / MinutesPerHour);
  const rest = String(minutes % MinutesPerHour).padStart(hours > 0 ? MinuteDigits : 1, '0');
  return hours > 0 ? `${hours} h ${rest} min` : `${rest} min`;
}

/** "✓ completed", "↪ diverted to EDFZ (self-reported)". */
export function legResultText(entry: LegProgress, t: TFunction): string {
  const outcome =
    entry.outcome === LegOutcome.completed
      ? t(CommonKey.toursLegCompleted)
      : entry.outcome === LegOutcome.diversion
        ? t(CommonKey.toursLegDiversion, { ident: entry.diversionTo ?? '' })
        : t(CommonKey.toursLegFailed);
  if (entry.evidence === Evidence.selfReported)
    return `${outcome} ${t(CommonKey.toursSelfReported)}`;
  if (entry.evidence === Evidence.matched) return `${outcome} ${t(CommonKey.toursMatched)}`;
  return outcome;
}

const EndKeys: Partial<Record<FlightEndReason, CommonKey>> = {
  [FlightEndReason.crashed]: CommonKey.flightsEndCrashed,
  [FlightEndReason.aborted]: CommonKey.flightsEndAborted,
  [FlightEndReason.disconnected]: CommonKey.flightsEndDisconnected,
};

/** One line of the flight list. */
export function flightText(flight: FlightSummary, t: TFunction): string {
  const unknown = t(CommonKey.flightsUnknownPlace);
  const line = t(CommonKey.flightsRow, {
    date: `${flight.startedAt.slice(0, DateLength)} ${flight.startedAt.slice(TimeStart, TimeStart + TimeLength)}`,
    aircraft: flight.aircraft ?? t(CommonKey.flightsUnknownAircraft),
    from: flight.departure ?? unknown,
    to: flight.arrival ?? unknown,
    distance: flight.distanceNm,
    duration: durationText(flight.airborneSeconds),
  });
  const end = EndKeys[flight.endReason];
  return end === undefined ? line : `${line} · ${t(end)}`;
}

/** "Hesse loop, leg 2 EDFM → XEDFS: ✓ completed", or "not a leg of the tour". */
export function flightLegText(flight: FlightSummary, t: TFunction): string {
  const validation = flight.validation;
  if (validation === null) return t(CommonKey.flightsNotMatched);
  return t(CommonKey.flightsLeg, {
    tour: validation.tourName,
    leg: validation.legIndex + 1,
    from: validation.from,
    to: validation.to,
    outcome: legResultText(
      {
        index: validation.legIndex,
        from: validation.from,
        to: validation.to,
        outcome: validation.outcome,
        evidence: Evidence.verified,
        diversionTo: validation.diversionTo,
        flightId: flight.id,
        at: flight.endedAt,
      },
      t,
    ),
  });
}

const RuleKeys: Readonly<Record<ValidationRule, CommonKey>> = {
  [ValidationRule.departure]: CommonKey.flightsRuleDeparture,
  [ValidationRule.destination]: CommonKey.flightsRuleDestination,
  [ValidationRule.fullStop]: CommonKey.flightsRuleFullStop,
  [ValidationRule.legOrder]: CommonKey.flightsRuleLegOrder,
  [ValidationRule.teleport]: CommonKey.flightsRuleTeleport,
  [ValidationRule.pause]: CommonKey.flightsRulePause,
  [ValidationRule.timeAcceleration]: CommonKey.flightsRuleTimeAcceleration,
  [ValidationRule.replay]: CommonKey.flightsRuleReplay,
  [ValidationRule.resumed]: CommonKey.flightsRuleResumed,
  [ValidationRule.diversion]: CommonKey.flightsRuleDiversion,
  [ValidationRule.altitudeBand]: CommonKey.flightsRuleAltitudeBand,
  [ValidationRule.speedLimit]: CommonKey.flightsRuleSpeedLimit,
  [ValidationRule.departureWindow]: CommonKey.flightsRuleDepartureWindow,
  [ValidationRule.timeLimit]: CommonKey.flightsRuleTimeLimit,
  [ValidationRule.touchdownRate]: CommonKey.flightsRuleTouchdownRate,
  [ValidationRule.waypoints]: CommonKey.flightsRuleWaypoints,
  [ValidationRule.touchAndGo]: CommonKey.flightsRuleTouchAndGo,
  [ValidationRule.lowPass]: CommonKey.flightsRuleLowPass,
  [ValidationRule.routeString]: CommonKey.flightsRuleRouteString,
  [ValidationRule.flightRules]: CommonKey.flightsRuleFlightRules,
  [ValidationRule.validity]: CommonKey.flightsRuleValidity,
  [ValidationRule.allowedAircraft]: CommonKey.flightsRuleAllowedAircraft,
  [ValidationRule.customs]: CommonKey.flightsRuleCustoms,
  [ValidationRule.ifrRoute]: CommonKey.flightsRuleIfrRoute,
  [ValidationRule.ifrLevel]: CommonKey.flightsRuleIfrLevel,
};

const OutcomeMarks: Readonly<Record<RuleOutcome, string>> = {
  [RuleOutcome.pass]: '✓',
  [RuleOutcome.fail]: '✗',
  [RuleOutcome.noted]: '•',
  [RuleOutcome.notVerifiable]: '?',
};

function detailText(rule: RuleResult, t: TFunction): string | null {
  const detail = rule.detail;
  if (detail === null) {
    return rule.rule === ValidationRule.destination && rule.outcome === RuleOutcome.fail
      ? t(CommonKey.flightsDetailNoLanding)
      : null;
  }
  if (rule.rule === ValidationRule.departure && detail === 'airborne') {
    return t(CommonKey.flightsDetailAirborne);
  }
  if (rule.rule === ValidationRule.legOrder) {
    return t(CommonKey.flightsDetailExpectedLeg, { leg: detail });
  }
  if (rule.rule === ValidationRule.teleport) {
    return t(CommonKey.flightsDetailTeleports, { count: Number(detail) });
  }
  if (rule.rule === ValidationRule.diversion && detail === DiversionCredit.refly) {
    return t(CommonKey.flightsDetailRefly);
  }
  if (rule.rule === ValidationRule.flightRules) return detail.toUpperCase();
  if (rule.rule === ValidationRule.fullStop) {
    const end = EndKeys[detail as FlightEndReason];
    return end === undefined ? detail : t(end);
  }
  return detail;
}

const SecondsPerHour = 3600;
const TwoDigits = 2;

/** Time since the flight started: "12:05", or "1:02:05" past an hour. */
export function flightClock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / SecondsPerHour);
  const minutes = Math.floor((whole % SecondsPerHour) / SecondsPerMinute);
  const rest = whole % SecondsPerMinute;
  const pad = (value: number) => String(value).padStart(TwoDigits, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

/**
 * "✓ Departure: EDFE", "✗ Destination: 14 NM", "• Pause: 120 s",
 * "✗ Altitude band: 9000 ft (12:00–18:00 into the flight)".
 */
export function ruleText(rule: RuleResult, t: TFunction): string {
  const detail = detailText(rule, t);
  const name = t(RuleKeys[rule.rule]);
  const text = `${OutcomeMarks[rule.outcome]} ${detail === null ? name : `${name}: ${detail}`}`;
  const segment = rule.segment;
  if (segment === undefined) return text;
  const from = flightClock(segment.fromSeconds);
  const to = flightClock(segment.toSeconds);
  return `${text} ${t(CommonKey.flightsSegment, { span: from === to ? from : `${from}–${to}` })}`;
}

/** Whether the flight under way left from where the leg does: the leg is being flown. */
export const flyingLeg = (
  status: RecorderStatus | undefined,
  leg: Pick<TourLeg, 'from'>,
): boolean => status?.current != null && status.current.departure === leg.from;
