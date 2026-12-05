/**
 * Basic tour and leg descriptions (plan, section 9; milestone M3): plain
 * sentences from the candidate's own data, in the UI language. Times are
 * UTC, courses magnetic with the true course alongside.
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  RouteTopology,
  type RouteCandidate,
  type RouteLeg,
  legSpokes,
} from '@xtour/core';

const MinutesPerHour = 60;
const CourseDigits = 3;
const FullTurn = 360;

export function formatDuration(minutes: number, t: TFunction): string {
  const hours = Math.floor(minutes / MinutesPerHour);
  return t(CommonKey.unitDuration, { hours, minutes: minutes % MinutesPerHour });
}

/** "045"; north is "360", as pilots write it. */
export function formatCourse(degrees: number): string {
  const whole = Math.round(degrees) % FullTurn;
  return String(whole === 0 ? FullTurn : whole).padStart(CourseDigits, '0');
}

/** "15 Jan, 09:30" in UTC, in the UI language's way. */
export function formatUtc(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

/** A route as the descriptions read it: a candidate, or a tour's stops and totals. */
export type DescribedRoute = Pick<RouteCandidate, 'legs' | 'totalNm' | 'flightMinutes' | 'days'> & {
  readonly airports: readonly NamedAirport[];
};
interface NamedAirport {
  readonly ident: string;
  readonly name: string;
}

export function tourDescription(
  candidate: DescribedRoute,
  topology: RouteTopology,
  t: TFunction,
): string {
  const first = candidate.airports[0];
  const last = candidate.airports[candidate.airports.length - 1];
  if (first === undefined || last === undefined) return '';
  const stops = Math.max(candidate.legs.length - 1, 0);
  const route =
    topology === RouteTopology.radialLoop
      ? t(CommonKey.generatorTourLoop, { ident: first.ident, name: first.name, count: stops })
      : topology === RouteTopology.hubAndSpoke
        ? t(CommonKey.generatorTourHub, {
            ident: first.ident,
            name: first.name,
            count: legSpokes(candidate.airports.map((airport) => airport.ident)).at(-1) ?? 0,
          })
        : t(CommonKey.generatorTourPointToPoint, {
            from: first.ident,
            fromName: first.name,
            to: last.ident,
            toName: last.name,
            count: stops,
          });
  const totals = t(CommonKey.generatorTourTotals, {
    count: candidate.legs.length,
    distance: Math.round(candidate.totalNm),
    duration: formatDuration(candidate.flightMinutes, t),
  });
  const days = t(CommonKey.generatorTourDays, { count: candidate.days });
  return `${route} ${totals} ${days}`;
}

export function legDescription(
  leg: RouteLeg,
  candidate: { readonly airports: readonly NamedAirport[] },
  t: TFunction,
  language: string,
): string {
  const name = (ident: string): string =>
    candidate.airports.find((airport) => airport.ident === ident)?.name ?? ident;
  return t(CommonKey.generatorLegText, {
    from: leg.from,
    fromName: name(leg.from),
    to: leg.to,
    toName: name(leg.to),
    distance: Math.round(leg.distanceNm),
    course: formatCourse(leg.courseMagnetic),
    courseTrue: formatCourse(leg.courseTrue),
    duration: formatDuration(leg.minutes, t),
    depart: formatUtc(leg.departAt, language),
    arrive: formatUtc(leg.arriveAt, language),
  });
}

export function alternatesText(leg: RouteLeg, t: TFunction): string {
  if (leg.alternates.length === 0) return t(CommonKey.generatorNoAlternates);
  return t(CommonKey.generatorAlternates, {
    list: leg.alternates
      .map((alternate) =>
        t(CommonKey.generatorAlternate, {
          ident: alternate.ident,
          distance: Math.round(alternate.distanceNm),
          bearing: formatCourse(alternate.bearingMagnetic),
        }),
      )
      .join(', '),
  });
}
