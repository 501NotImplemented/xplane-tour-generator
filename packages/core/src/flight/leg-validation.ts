/**
 * Leg completion validation (plan, section 11): the local equivalent of an
 * IVAO tour leg report. A recorded flight is matched to a leg of the active
 * tour and checked against the MVP rule set:
 *
 * - departure: the flight began on the ground at the leg's departure;
 * - destination: it ended at the leg's destination, or at one of the leg's
 *   listed alternates (a diversion: completed and marked so, when the tour
 *   allows diversions; the next leg still starts from the planned
 *   destination);
 * - full stop: it ended stopped on the ground, not in a touch-and-go;
 * - leg order: in-order tours fly the next open leg;
 * - teleport: no position jump (fails the leg when the tour detects them);
 * - pause, time acceleration, replay: noted, never failing (MVP);
 * - continued from a saved situation (resumed-flight.ts): noted, when it was;
 * - the extended rules the tour or the leg sets (Phase 3, leg-rules.ts).
 *
 * Every rule is listed with its outcome, so a result explains itself.
 * Validation is honest and explainable, not cheat-proof (section 11).
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import { DiversionCredit, LegOrder, TourStatus } from '../tour/tour.constants';
import type { Tour, TourLeg, TourProgress } from '../tour/tour-types';
import {
  AirportMatchRadiusNm,
  Evidence,
  FlightEndReason,
  FlightEventKind,
  LegOutcome,
  RuleOutcome,
  ValidationRule,
} from './flight.constants';
import type { FlightRecord, LegProgress, LegValidation, RuleResult } from './flight-types';
import { checkExtendedRules, effectiveDiversion } from './leg-rules';

const near = (a: GeoPoint, b: GeoPoint): boolean =>
  greatCircleDistanceNm(a, b) <= AirportMatchRadiusNm;
const nm = (a: GeoPoint, b: GeoPoint): string => `${Math.round(greatCircleDistanceNm(a, b))} NM`;

const OutcomeRank: Readonly<Record<LegOutcome, number>> = {
  [LegOutcome.failed]: 0,
  [LegOutcome.diversion]: 1,
  [LegOutcome.completed]: 2,
};

/** Leg results of the tour that still fit its legs. */
export function legResults(tour: Pick<Tour, 'progress' | 'legs'>): LegProgress[] {
  return tour.progress.legs.filter((entry) => fits(entry, tour.legs));
}

const fits = (entry: LegProgress, legs: readonly TourLeg[]): boolean =>
  legs[entry.index]?.from === entry.from && legs[entry.index]?.to === entry.to;

const isDone = (entry: LegProgress): boolean => entry.outcome !== LegOutcome.failed;

/** Indexes of the legs not yet completed, in order. */
export function openLegs(tour: Pick<Tour, 'progress' | 'legs'>): number[] {
  const done = new Set(
    legResults(tour)
      .filter(isDone)
      .map((entry) => entry.index),
  );
  return tour.legs.map((_, index) => index).filter((index) => !done.has(index));
}

function arrivesAt(flight: FlightRecord, tour: Tour, index: number): boolean {
  const arrival = flight.arrival;
  const leg = tour.legs[index];
  const to = tour.stops[index + 1];
  if (arrival === null || leg === undefined || to === undefined) return false;
  return near(arrival, to) || leg.alternates.some((alternate) => near(arrival, alternate));
}

/**
 * The leg of the tour this flight was, or undefined when it is not one of
 * the open legs (it then goes to the logbook only).
 */
export function matchLeg(flight: FlightRecord, tour: Tour): number | undefined {
  if (flight.takeoffs === 0 && !flight.startedAirborne) return undefined;
  const open = openLegs(tour);
  const departsFrom = (index: number): boolean => {
    const from = tour.stops[index];
    return !flight.startedAirborne && from !== undefined && near(flight.departure, from);
  };
  const next = open[0];
  if (next === undefined) return undefined;
  if (tour.rules.legOrder === LegOrder.inOrder) {
    if (departsFrom(next)) return next;
    const other = open.find(departsFrom);
    if (other !== undefined) return other;
    return flight.startedAirborne && arrivesAt(flight, tour, next) ? next : undefined;
  }
  const candidates = flight.startedAirborne
    ? open.filter((index) => arrivesAt(flight, tour, index))
    : open.filter(departsFrom);
  return candidates.find((index) => arrivesAt(flight, tour, index)) ?? candidates[0];
}

/** Checks the flight against one leg; lists every rule. */
export function validateLeg(flight: FlightRecord, tour: Tour, legIndex: number): LegValidation {
  const leg = tour.legs[legIndex];
  const from = tour.stops[legIndex];
  const to = tour.stops[legIndex + 1];
  if (leg === undefined || from === undefined || to === undefined) {
    throw new RangeError(`the tour has no leg ${legIndex}`);
  }
  const rules: RuleResult[] = [];
  const rule = (name: ValidationRule, outcome: RuleOutcome, detail: string | null = null) =>
    rules.push({ rule: name, outcome, detail });

  if (flight.startedAirborne) rule(ValidationRule.departure, RuleOutcome.fail, 'airborne');
  else if (near(flight.departure, from))
    rule(ValidationRule.departure, RuleOutcome.pass, from.ident);
  else rule(ValidationRule.departure, RuleOutcome.fail, nm(flight.departure, from));

  let diversionTo: string | null = null;
  const arrival = flight.arrival;
  if (arrival === null) {
    rule(ValidationRule.destination, RuleOutcome.fail, null);
  } else if (near(arrival, to)) {
    rule(ValidationRule.destination, RuleOutcome.pass, to.ident);
  } else {
    const alternate = effectiveDiversion(tour, legIndex).allowed
      ? leg.alternates.find((candidate) => near(arrival, candidate))
      : undefined;
    if (alternate === undefined)
      rule(ValidationRule.destination, RuleOutcome.fail, nm(arrival, to));
    else {
      diversionTo = alternate.ident;
      rule(ValidationRule.destination, RuleOutcome.pass, alternate.ident);
      // The author asks for the leg to be flown again after a diversion.
      if (effectiveDiversion(tour, legIndex).credit === DiversionCredit.refly) {
        rule(ValidationRule.diversion, RuleOutcome.fail, DiversionCredit.refly);
      }
    }
  }

  rule(
    ValidationRule.fullStop,
    flight.endReason === FlightEndReason.fullStop ? RuleOutcome.pass : RuleOutcome.fail,
    flight.endReason === FlightEndReason.fullStop ? null : flight.endReason,
  );

  const inOrder = tour.rules.legOrder === LegOrder.inOrder;
  const next = openLegs(tour)[0];
  rule(
    ValidationRule.legOrder,
    !inOrder || next === undefined || next === legIndex ? RuleOutcome.pass : RuleOutcome.fail,
    inOrder && next !== undefined && next !== legIndex ? String(next + 1) : null,
  );

  const events = (kind: FlightEventKind) => flight.events.filter((event) => event.kind === kind);
  const teleports = events(FlightEventKind.teleport);
  rule(
    ValidationRule.teleport,
    teleports.length === 0
      ? RuleOutcome.pass
      : tour.rules.teleportDetection
        ? RuleOutcome.fail
        : RuleOutcome.noted,
    teleports.length === 0 ? null : String(teleports.length),
  );
  const totalSeconds = (kind: FlightEventKind): number =>
    events(kind).reduce((sum, event) => sum + (event.seconds ?? 0), 0);
  for (const [name, kind] of [
    [ValidationRule.pause, FlightEventKind.pause],
    [ValidationRule.timeAcceleration, FlightEventKind.timeAcceleration],
    [ValidationRule.replay, FlightEventKind.replay],
  ] as const) {
    const seconds = totalSeconds(kind);
    const any = events(kind).length > 0;
    rule(name, any ? RuleOutcome.noted : RuleOutcome.pass, any ? `${Math.round(seconds)} s` : null);
  }
  if (events(FlightEventKind.resumed).length > 0) {
    rule(ValidationRule.resumed, RuleOutcome.noted);
  }
  rules.push(...checkExtendedRules(flight, tour, legIndex));

  const failed = rules.some((result) => result.outcome === RuleOutcome.fail);
  return {
    tourId: tour.id,
    tourName: tour.name,
    legIndex,
    from: leg.from,
    to: leg.to,
    outcome: failed
      ? LegOutcome.failed
      : diversionTo === null
        ? LegOutcome.completed
        : LegOutcome.diversion,
    diversionTo: failed ? null : diversionTo,
    rules,
  };
}

/** The progress with the legs' results recounted (completed legs, status, times). */
function recount(progress: TourProgress, legs: readonly TourLeg[], now: Date): TourProgress {
  const kept = progress.legs.filter((entry) => fits(entry, legs));
  const completedLegs = [...new Set(kept.filter(isDone).map((entry) => entry.index))].sort(
    (a, b) => a - b,
  );
  const all = legs.length > 0 && completedLegs.length === legs.length;
  const started = kept.length > 0 || progress.status !== TourStatus.planned;
  return {
    status: all ? TourStatus.completed : started ? TourStatus.inProgress : TourStatus.planned,
    completedLegs,
    legs: kept,
    startedAt: started ? (progress.startedAt ?? now.toISOString()) : progress.startedAt,
    completedAt: all ? (progress.completedAt ?? now.toISOString()) : null,
  };
}

/**
 * The tour with a leg result added. A leg keeps its best result: a
 * completion is not replaced by a later failure (a re-flown leg), and a
 * diversion is replaced by a completion.
 */
export function recordLegResult(tour: Tour, entry: LegProgress, now: Date): Tour {
  const previous = tour.progress.legs.find(
    (existing) => existing.index === entry.index && fits(existing, tour.legs),
  );
  const better =
    previous === undefined || OutcomeRank[entry.outcome] >= OutcomeRank[previous.outcome];
  const legs = better
    ? [...tour.progress.legs.filter((existing) => existing.index !== entry.index), entry]
    : [...tour.progress.legs];
  return {
    ...tour,
    updatedAt: now.toISOString(),
    progress: recount(
      { ...tour.progress, legs: legs.sort((a, b) => a.index - b.index) },
      tour.legs,
      now,
    ),
  };
}

/** Marks the tour as being flown (the active tour). */
export function startTour(tour: Tour, now: Date): Tour {
  if (tour.progress.status !== TourStatus.planned) return tour;
  return {
    ...tour,
    updatedAt: now.toISOString(),
    progress: { ...tour.progress, status: TourStatus.inProgress, startedAt: now.toISOString() },
  };
}

/** After an edit: results of legs whose airports changed are dropped. */
export function keepProgress(
  progress: TourProgress,
  legs: readonly TourLeg[],
  now: Date,
  origins?: readonly (number | undefined)[],
): TourProgress {
  const moved =
    origins === undefined
      ? progress
      : { ...progress, legs: reindexResults(progress.legs, origins, legs) };
  return recount(moved, legs, now);
}

/**
 * Leg results moved to the new positions of their legs: `origins` gives,
 * for each new leg, the old leg it still is (legOrigins). A result of a
 * leg that is gone, or that an edit split or joined, is dropped.
 */
export function reindexResults(
  entries: readonly LegProgress[],
  origins: readonly (number | undefined)[],
  legs: readonly TourLeg[],
): LegProgress[] {
  const newIndex = new Map<number, number>();
  origins.forEach((old, index) => {
    if (old !== undefined) newIndex.set(old, index);
  });
  return entries.flatMap((entry) => {
    const index = newIndex.get(entry.index);
    if (index === undefined) return [];
    const moved = { ...entry, index };
    return fits(moved, legs) ? [moved] : [];
  });
}

/** How many completed or diverted legs the new progress lost. */
export function droppedResults(before: TourProgress, after: TourProgress): number {
  return Math.max(0, before.completedLegs.length - after.completedLegs.length);
}

/** A leg result from a validation. */
export function legProgressOf(
  validation: LegValidation,
  flightId: string,
  at: string,
): LegProgress {
  return {
    index: validation.legIndex,
    from: validation.from,
    to: validation.to,
    outcome: validation.outcome,
    evidence: Evidence.verified,
    diversionTo: validation.diversionTo,
    flightId,
    at,
  };
}

/** A leg the user says they flew, without a recording (section 11, "Completion handling"). */
export function selfReportedLeg(tour: Tour, legIndex: number, now: Date): LegProgress {
  const leg = tour.legs[legIndex];
  if (leg === undefined) throw new RangeError(`the tour has no leg ${legIndex}`);
  return {
    index: legIndex,
    from: leg.from,
    to: leg.to,
    outcome: LegOutcome.completed,
    evidence: Evidence.selfReported,
    diversionTo: null,
    flightId: null,
    at: now.toISOString(),
  };
}
