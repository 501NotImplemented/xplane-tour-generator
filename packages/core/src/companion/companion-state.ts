/**
 * What the second-screen companion shows (plan, section 22.1, item 2):
 * the active tour's current and next leg, the destination's runways,
 * frequencies and elevation, the alternates, the rules, the destination's
 * latest METAR and the leg checklist. Read-only; built here from what the
 * server already knows, so the page and (later) the X-Plane window show
 * the same.
 */
import type { SightAround } from '../sights/sights-around';
import type { CompanionStrip } from '../terrain/route-strip';
import type { AirportDetail } from '../airports/airport';
import type { MetarReport } from '../airports/metar-report';
import { checklist, type ChecklistLine } from '../booklet/booklet-model';
import type { FlightRecord, RecorderStatus } from '../flight/flight-types';
import { liveRules, type LiveRule } from './companion-rules';
import type { Tour, TourRules } from '../tour/tour-types';
import { timetableFlightSummary } from '../timetable/timetable-schedule';

export interface CompanionAirport {
  readonly ident: string;
  readonly name: string;
  readonly elevationFeet: number | null;
  readonly runways: readonly {
    readonly name: string;
    readonly lengthMeters: number;
    readonly surface: string;
  }[];
  readonly frequencies: readonly {
    readonly kind: string;
    readonly megahertz: number;
    readonly name: string;
  }[];
}

export interface CompanionLeg {
  /** From 0. */
  readonly index: number;
  readonly from: CompanionAirport;
  readonly to: CompanionAirport;
  readonly distanceNm: number;
  readonly courseMagnetic: number;
  readonly minutes: number;
  readonly departAt: string;
  readonly arriveAt: string;
  readonly alternates: readonly {
    readonly ident: string;
    readonly name: string;
    readonly distanceNm: number;
    readonly bearingMagnetic: number;
  }[];
  /** An airline tour's positioning leg. */
  readonly positioning: boolean;
  /** The timetable flight it flies, as printed; null: none. */
  readonly timetable: string | null;
}

/** A badge level the last flight earned, its name in the UI language. */
export interface CompanionBadge {
  readonly name: string;
  readonly level: number;
  readonly levels: number;
}

export interface CompanionState {
  /** Null when no tour is active. */
  readonly tour: {
    readonly id: string;
    readonly name: string;
    readonly legs: number;
    readonly completed: number;
    readonly rules: TourRules;
  } | null;
  /** The flight being recorded, or null. */
  readonly flight: {
    readonly state: RecorderStatus['state'];
    readonly airborneMinutes: number;
    readonly distanceNm: number;
    readonly departure: string | null;
  } | null;
  /** The first leg not flown yet; null when all are (or no tour). */
  readonly current: CompanionLeg | null;
  readonly next: CompanionLeg | null;
  /** The current leg's destination weather; null when unknown. */
  readonly metar: MetarReport | null;
  /** The current leg's rules checked on the flight so far; empty when no flight. */
  readonly liveRules: readonly LiveRule[];
  readonly checklist: readonly ChecklistLine[];
  /** The current leg's sights near the aircraft, the nearest first; absent or empty: none. */
  readonly sights?: readonly SightAround[];
  /** The ground under the current leg with the aircraft on it; absent: not known. */
  readonly strip?: CompanionStrip;
  /** Badges the flight that just ended earned (for an hour after it); absent or empty: none. */
  readonly newBadges?: readonly CompanionBadge[];
  readonly at: string;
}

const SecondsPerMinute = 60;

/** The airport as the companion shows it; the leg's ident alone when the database lacks it. */
function companionAirport(
  ident: string,
  detail: AirportDetail | undefined,
  fallbackName: string,
): CompanionAirport {
  return {
    ident,
    name: detail?.name ?? fallbackName,
    elevationFeet: detail?.elevationFeet ?? null,
    runways: (detail?.runways ?? []).map(({ name, lengthMeters, surface }) => ({
      name,
      lengthMeters,
      surface,
    })),
    frequencies: (detail?.frequencies ?? []).map(({ kind, megahertz, name }) => ({
      kind,
      megahertz,
      name,
    })),
  };
}

/** The index of the first leg not flown yet, or undefined when every leg is. */
export function currentLegIndex(tour: Pick<Tour, 'legs' | 'progress'>): number | undefined {
  const done = new Set(tour.progress.completedLegs);
  const index = tour.legs.findIndex((_, legIndex) => !done.has(legIndex));
  return index === -1 ? undefined : index;
}

export function companionState(input: {
  readonly tour: Tour | undefined;
  readonly status: RecorderStatus;
  readonly airport: (ident: string) => AirportDetail | undefined;
  readonly metar: MetarReport | null;
  /** The flight so far (FlightRecorder.snapshot); absent: no live check. */
  readonly flight?: FlightRecord | null;
  readonly now: Date;
}): CompanionState {
  const { tour, status } = input;
  const flight =
    status.current === null
      ? null
      : {
          state: status.state,
          airborneMinutes: Math.round(status.current.airborneSeconds / SecondsPerMinute),
          distanceNm: status.current.distanceNm,
          departure: status.current.departure,
        };
  if (tour === undefined) {
    return {
      tour: null,
      flight,
      current: null,
      next: null,
      metar: null,
      liveRules: [],
      checklist: [],
      at: input.now.toISOString(),
    };
  }
  const names = new Map(tour.stops.map((stop) => [stop.ident, stop.name]));
  const leg = (index: number | undefined): CompanionLeg | null => {
    const found = index === undefined ? undefined : tour.legs[index];
    if (found === undefined || index === undefined) return null;
    return {
      index,
      from: companionAirport(
        found.from,
        input.airport(found.from),
        names.get(found.from) ?? found.from,
      ),
      to: companionAirport(found.to, input.airport(found.to), names.get(found.to) ?? found.to),
      distanceNm: found.distanceNm,
      courseMagnetic: found.courseMagnetic,
      minutes: found.minutes,
      departAt: found.departAt,
      arriveAt: found.arriveAt,
      alternates: found.alternates.map(({ ident, name, distanceNm, bearingMagnetic }) => ({
        ident,
        name,
        distanceNm,
        bearingMagnetic,
      })),
      positioning: found.positioning === true,
      timetable: found.timetable === undefined ? null : timetableFlightSummary(found.timetable),
    };
  };
  const index = currentLegIndex(tour);
  return {
    tour: {
      id: tour.id,
      name: tour.name,
      legs: tour.legs.length,
      completed: tour.progress.completedLegs.length,
      rules: tour.rules,
    },
    flight,
    current: leg(index),
    next: leg(index === undefined ? undefined : index + 1),
    metar: index === undefined ? null : input.metar,
    liveRules:
      index === undefined || input.flight === undefined || input.flight === null
        ? []
        : liveRules(input.flight, tour, index),
    checklist: checklist(tour),
    at: input.now.toISOString(),
  };
}
