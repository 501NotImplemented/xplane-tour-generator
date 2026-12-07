/**
 * The check before a tour is published (plan, section 13, "Tour Editor"):
 * what would trip up another pilot who downloads it. Problems should be
 * fixed before publishing; notes are worth a look but may be meant. The
 * check never blocks an export: the author decides.
 *
 * Pure: whether an airport is known comes from the caller.
 */
import { checkCustomsLeg, CustomsStatus } from '../customs/customs';
import { briefingFactIdents } from './briefing-facts';
import { insideDepartureWindow, insideValidity, validityEnd } from '../flight/leg-rules';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { isCivilDaylight } from '../geo/sun';
import { coursePosition } from '../sights/leg-sights';
import { FlightRules } from './tour.constants';
import type { Tour, TourLeg, TourStop } from './tour-types';

export const CheckSeverity = {
  /** Should be fixed before publishing. */
  problem: 'problem',
  /** Worth a look; may be meant. */
  note: 'note',
} as const;
export type CheckSeverity = (typeof CheckSeverity)[keyof typeof CheckSeverity];

export const CheckCode = {
  unknownAirport: 'unknown-airport',
  legTooLong: 'leg-too-long',
  legTooShort: 'leg-too-short',
  noAlternates: 'no-alternates',
  departsInDark: 'departs-in-dark',
  arrivesInDark: 'arrives-in-dark',
  legsOverlap: 'legs-overlap',
  outsideDepartureWindow: 'outside-departure-window',
  timeLimitTooShort: 'time-limit-too-short',
  altitudeBandInverted: 'altitude-band-inverted',
  waypointOffCourse: 'waypoint-off-course',
  validityInverted: 'validity-inverted',
  validityEnded: 'validity-ended',
  plannedOutsideValidity: 'planned-outside-validity',
  noAuthor: 'no-author',
  noBriefing: 'no-briefing',
  missingTranslation: 'missing-translation',
  /** Made in bulk by a series and not looked over yet. */
  notReviewed: 'not-reviewed',
  /** Clear customs: a border leg's airport is not an airport of entry. */
  customsMissing: 'customs-missing',
  /** Clear customs: a border leg's country has no list of airports of entry. */
  customsNotCovered: 'customs-not-covered',
} as const;
export type CheckCode = (typeof CheckCode)[keyof typeof CheckCode];

export interface CheckFinding {
  readonly code: CheckCode;
  readonly severity: CheckSeverity;
  /** The leg it is about, from 0. */
  readonly leg?: number;
  /** What the message names: an airport, a distance, a time, a language. */
  readonly values?: Readonly<Record<string, string | number>>;
}

export const TourCheckLimit = {
  /** A waypoint farther off the course line than this is likely misplaced. */
  waypointOffCourseNm: 10,
} as const;

export interface TourCheckOptions {
  readonly now: Date;
  /** Whether the airport database knows an airport. */
  readonly knows: (ident: string) => boolean;
  /** The languages the application speaks: a briefing should have them all. */
  readonly languages: readonly string[];
}

const TwoDigits = 2;
const pad = (value: number): string => String(value).padStart(TwoDigits, '0');
/** "14:05Z". */
const hhmm = (instant: string): string => {
  const date = new Date(instant);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}Z`;
};
const rounded = (value: number): number => Math.round(value);

function checkAirports(tour: Tour, options: TourCheckOptions): CheckFinding[] {
  const atAirports = tour.legs.flatMap((leg) =>
    leg.waypoints.flatMap((waypoint) =>
      waypoint.action !== undefined
        ? [waypoint.ident ?? `${waypoint.latitude}, ${waypoint.longitude}`]
        : [],
    ),
  );
  // Airports the briefings refer to (briefing-facts.ts): unknown ones show
  // as a bare ident to every reader.
  const inBriefings = [
    ...Object.values(tour.briefings ?? {}).map((briefing) => briefing.text),
    ...tour.legs.flatMap((leg) => Object.values(leg.booklet ?? {})),
  ].flatMap(briefingFactIdents);
  const idents = [
    ...new Set([...tour.stops.map((stop) => stop.ident), ...atAirports, ...inBriefings]),
  ];
  return idents
    .filter((ident) => !options.knows(ident))
    .map((ident) => ({
      code: CheckCode.unknownAirport,
      severity: CheckSeverity.problem,
      values: { airport: ident },
    }));
}

function checkLeg(
  tour: Tour,
  leg: TourLeg,
  index: number,
  stops: ReadonlyMap<string, TourStop>,
): CheckFinding[] {
  const found: CheckFinding[] = [];
  const add = (
    code: CheckCode,
    severity: CheckSeverity,
    values?: Record<string, string | number>,
  ) => found.push({ code, severity, leg: index, ...(values ? { values } : {}) });
  const { legNm } = tour.aircraft.profile;

  if (leg.distanceNm > legNm.max) {
    add(CheckCode.legTooLong, CheckSeverity.problem, {
      distance: rounded(leg.distanceNm),
      max: legNm.max,
    });
  } else if (leg.distanceNm < legNm.min) {
    add(CheckCode.legTooShort, CheckSeverity.note, {
      distance: rounded(leg.distanceNm),
      min: legNm.min,
    });
  }
  if (leg.alternates.length === 0) add(CheckCode.noAlternates, CheckSeverity.note);

  const visual =
    tour.rules.flightRules === FlightRules.vfr ||
    (tour.rules.flightRules === FlightRules.any && tour.aircraft.profile.visualRules);
  const from = stops.get(leg.from);
  const to = stops.get(leg.to);
  if (visual && from !== undefined && !isCivilDaylight(from, new Date(leg.departAt))) {
    add(CheckCode.departsInDark, CheckSeverity.problem, {
      airport: leg.from,
      at: hhmm(leg.departAt),
    });
  }
  if (visual && to !== undefined && !isCivilDaylight(to, new Date(leg.arriveAt))) {
    add(CheckCode.arrivesInDark, CheckSeverity.problem, {
      airport: leg.to,
      at: hhmm(leg.arriveAt),
    });
  }

  if (tour.rules.customs === true && from !== undefined && to !== undefined) {
    const customs = checkCustomsLeg(from, to, new Date(leg.departAt));
    for (const airport of customs.missing) {
      add(CheckCode.customsMissing, CheckSeverity.problem, { airport });
    }
    if (customs.status === CustomsStatus.notCovered) {
      for (const country of customs.notCovered) {
        add(CheckCode.customsNotCovered, CheckSeverity.note, { country });
      }
    }
  }

  const rules = leg.rules;
  if (rules?.departureWindow !== undefined) {
    if (!insideDepartureWindow(rules.departureWindow, new Date(leg.departAt))) {
      add(CheckCode.outsideDepartureWindow, CheckSeverity.problem, {
        at: hhmm(leg.departAt),
        from: rules.departureWindow.from,
        to: rules.departureWindow.to,
      });
    }
  }
  if (rules?.timeLimitMinutes !== undefined && rules.timeLimitMinutes < leg.minutes) {
    add(CheckCode.timeLimitTooShort, CheckSeverity.problem, {
      limit: rules.timeLimitMinutes,
      planned: rounded(leg.minutes),
    });
  }
  const band = rules?.altitudeBand;
  if (
    band !== undefined &&
    band.minFeet !== null &&
    band.maxFeet !== null &&
    band.minFeet > band.maxFeet
  ) {
    add(CheckCode.altitudeBandInverted, CheckSeverity.problem, {
      min: band.minFeet,
      max: band.maxFeet,
    });
  }

  if (from !== undefined && to !== undefined) {
    for (const waypoint of leg.waypoints) {
      const position = coursePosition(from, to, waypoint);
      const beyond = position.alongNm < 0 || position.alongNm > leg.distanceNm;
      // Before the departure or past the destination: how far from the nearer end.
      const off = beyond
        ? Math.min(greatCircleDistanceNm(from, waypoint), greatCircleDistanceNm(to, waypoint))
        : Math.abs(position.crossNm);
      if (off > TourCheckLimit.waypointOffCourseNm) {
        add(CheckCode.waypointOffCourse, CheckSeverity.note, {
          waypoint:
            waypoint.ident ?? waypoint.name ?? `${waypoint.latitude}, ${waypoint.longitude}`,
          distance: rounded(off),
        });
      }
    }
  }
  return found;
}

function checkTiming(tour: Tour, options: TourCheckOptions): CheckFinding[] {
  const found: CheckFinding[] = [];
  tour.legs.forEach((leg, index) => {
    const before = tour.legs[index - 1];
    if (before !== undefined && Date.parse(leg.departAt) < Date.parse(before.arriveAt)) {
      found.push({ code: CheckCode.legsOverlap, severity: CheckSeverity.problem, leg: index });
    }
  });
  const validity = tour.rules.validity;
  if (validity === null) return found;
  if (
    validity.from !== null &&
    validity.to !== null &&
    Date.parse(validity.from) > (validityEnd(validity) ?? Infinity)
  ) {
    found.push({ code: CheckCode.validityInverted, severity: CheckSeverity.problem });
    return found;
  }
  const end = validityEnd(validity);
  if (end !== null && end < options.now.getTime()) {
    found.push({
      code: CheckCode.validityEnded,
      severity: CheckSeverity.problem,
      values: { to: validity.to ?? '' },
    });
  }
  tour.legs.forEach((leg, index) => {
    if (!insideValidity(validity, Date.parse(leg.departAt))) {
      found.push({
        code: CheckCode.plannedOutsideValidity,
        severity: CheckSeverity.note,
        leg: index,
      });
    }
  });
  return found;
}

function checkAuthoring(tour: Tour, options: TourCheckOptions): CheckFinding[] {
  const found: CheckFinding[] = [];
  if (tour.reviewed === false) {
    found.push({ code: CheckCode.notReviewed, severity: CheckSeverity.problem });
  }
  // The package licence (CC BY 4.0) asks to credit the author by name.
  if ((tour.author.name ?? '').trim() === '') {
    found.push({ code: CheckCode.noAuthor, severity: CheckSeverity.problem });
  }
  const briefings = Object.entries(tour.briefings ?? {}).filter(
    ([, briefing]) => briefing.text.trim() !== '' || briefing.title.trim() !== '',
  );
  if (briefings.length === 0) {
    if (tour.description.trim() === '') {
      found.push({ code: CheckCode.noBriefing, severity: CheckSeverity.note });
    }
    return found;
  }
  const written = new Set(briefings.map(([language]) => language));
  for (const language of options.languages) {
    if (!written.has(language)) {
      found.push({
        code: CheckCode.missingTranslation,
        severity: CheckSeverity.note,
        values: { language },
      });
    }
  }
  return found;
}

/** Everything worth fixing or looking at before the tour is shared; problems first. */
export function checkTour(tour: Tour, options: TourCheckOptions): CheckFinding[] {
  const stops = new Map(tour.stops.map((stop) => [stop.ident, stop]));
  const findings = [
    ...checkAirports(tour, options),
    ...tour.legs.flatMap((leg, index) => checkLeg(tour, leg, index, stops)),
    ...checkTiming(tour, options),
    ...checkAuthoring(tour, options),
  ];
  const rank = (finding: CheckFinding) => (finding.severity === CheckSeverity.problem ? 0 : 1);
  return findings
    .map((finding, order) => ({ finding, order }))
    .sort((a, b) => rank(a.finding) - rank(b.finding) || a.order - b.order)
    .map(({ finding }) => finding);
}
