/**
 * Timetables the pilot reads from a picture or a page (plan, section 22.1,
 * "Timetables in many formats", slice 2): the lines as printed, each city
 * beside the airport it was matched to, and the checks that find a line
 * read wrong. The picture itself is never kept.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';

export const TimetableFormat = { name: 'xtour-timetable', version: 1 } as const;

/** How the printed timetable is laid out. */
export const TimetableLayout = {
  /** One airport's departures (or arrivals): the origin is in the heading. */
  airportBoard: 'airport-board',
  /** An advertisement or free text: routes, usually with no times. */
  advert: 'advert',
  /** An airline's system timetable: city-pair tables, flight numbers, multi-stop flights. */
  system: 'system',
  /** One flight number's route: its stops with times down the page. */
  flight: 'flight',
  /** Text and files: pasted tables, CSV, a PDF's text, a current timetable. */
  text: 'text',
} as const;
export type TimetableLayout = (typeof TimetableLayout)[keyof typeof TimetableLayout];

/** What the printed times are: each airport's local time, Moscow time, or not known. */
/** Times as printed: each airport's local time, Moscow time, UTC, or not said. */
export const TimeBasis = {
  local: 'local',
  moscow: 'moscow',
  utc: 'utc',
  unknown: 'unknown',
} as const;
export type TimeBasis = (typeof TimeBasis)[keyof typeof TimeBasis];

/** How sure the reading of a line is. */
export const LineReading = { sure: 'sure', unsure: 'unsure', unread: 'unread' } as const;
export type LineReading = (typeof LineReading)[keyof typeof LineReading];

export interface TimetableLine {
  /** The cities as printed ("Киев"). */
  readonly from: string;
  readonly to: string;
  /** The airports they were matched to; null: none yet. */
  readonly fromIdent: string | null;
  readonly toIdent: string | null;
  readonly flightNumber: string | null;
  /** The aircraft type as printed ("Ил-18", "An-24"); null: not printed. */
  readonly aircraft: string | null;
  /** The days as printed ("еж.", "1,3,5,7", "x6"). */
  readonly days: string | null;
  /** The times as printed ("15-45"). */
  readonly departs: string | null;
  readonly arrives: string | null;
  /** The fare as printed, in the timetable's currency. */
  readonly fare: string | null;
  readonly remarks: string | null;
  readonly reading: LineReading;
}

export interface Timetable {
  readonly format: typeof TimetableFormat.name;
  readonly formatVersion: number;
  readonly id: string;
  readonly title: string;
  readonly issuer: string | null;
  /** Dates as printed or as ISO dates. */
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly timeBasis: TimeBasis;
  readonly currency: string | null;
  readonly layout: TimetableLayout;
  /** The picture's file name, for the pilot to find it again; never the picture. */
  readonly pictureName: string | null;
  readonly lines: readonly TimetableLine[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

const DaysPerWeek = 7;
/** 1 Monday … 7 Sunday. */
const Weekdays: readonly number[] = Array.from({ length: DaysPerWeek }, (_, index) => index + 1);
const DailyWords = new Set(['еж', 'ежедн', 'ежедневно', 'щоденно', 'щод', 'daily', 'd']);
const DayNames: Readonly<Record<string, number>> = {
  mo: 1,
  tu: 2,
  we: 3,
  th: 4,
  fr: 5,
  sa: 6,
  su: 7,
  пн: 1,
  вт: 2,
  ср: 3,
  чт: 4,
  пт: 5,
  сб: 6,
  вс: 7,
  нд: 7,
};
const ExceptPrefix = /^(?:x|х|кр\.?|кроме|крім|except)\s*/u;

/**
 * The weekdays (1 Monday … 7 Sunday) of a printed days column; null when it
 * cannot be understood.
 */
export function parseDays(raw: string): readonly number[] | null {
  const text = raw.trim().toLowerCase().replace(/\.+$/u, '').trim();
  if (text === '') return null;
  if (DailyWords.has(text)) return [...Weekdays];
  const except = ExceptPrefix.exec(text);
  if (except !== null) {
    const left = dayList(text.slice(except[0].length));
    return left === null ? null : Weekdays.filter((day) => !left.includes(day));
  }
  return dayList(text);
}

/** "1,3,5,7", "135", "Mo-Fr", "пн, ср": the weekdays, sorted; null otherwise. */
function dayList(text: string): number[] | null {
  const range = /^(\p{L}{2})\s*[-–]\s*(\p{L}{2})$/u.exec(text);
  if (range !== null) {
    const first = DayNames[range[1] ?? ''];
    const last = DayNames[range[2] ?? ''];
    if (first === undefined || last === undefined || first > last) return null;
    return Weekdays.filter((day) => day >= first && day <= last);
  }
  const parts = text.split(/[\s,;.]+/u).filter((part) => part !== '');
  const days = new Set<number>();
  for (const part of parts) {
    const named = DayNames[part];
    if (named !== undefined) {
      days.add(named);
      continue;
    }
    if (!/^[1-7]+$/u.test(part)) return null;
    for (const digit of part) days.add(Number(digit));
  }
  return days.size === 0 ? null : [...days].sort((a, b) => a - b);
}

const MinutesPerHour = 60;
const HoursPerDay = 24;
const HalfDayHours = 12;
const MinutesPerDay = HoursPerDay * MinutesPerHour;

/** Minutes after midnight of a printed time ("15-45", "15.45", "1545", "3:45 PM"); null otherwise. */
export function parseTime(raw: string): number | null {
  const text = raw.trim().toLowerCase();
  const match =
    /^(\d{1,2})\s*[-–—.:h]+\s*(\d{2})\s*(am|pm)?$/u.exec(text) ?? /^(\d{2})(\d{2})$/u.exec(text);
  if (match === null) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const half = match[3];
  if (minutes >= MinutesPerHour) return null;
  if (half !== undefined) {
    if (hours < 1 || hours > HalfDayHours) return null;
    hours = (hours % HalfDayHours) + (half === 'pm' ? HalfDayHours : 0);
  }
  if (hours >= HoursPerDay) return null;
  return hours * MinutesPerHour + minutes;
}

/** Something about a line to check against the picture. */
export const TimetableIssue = {
  unread: 'unread',
  unsure: 'unsure',
  noAirport: 'no-airport',
  sameAirport: 'same-airport',
  badDays: 'bad-days',
  badTime: 'bad-time',
  /** Faster than any airliner flies the leg: a time or a city read wrong. */
  tooFast: 'too-fast',
  /** Slower than any aircraft: a time read wrong, or a stop on the way. */
  tooSlow: 'too-slow',
} as const;
export type TimetableIssue = (typeof TimetableIssue)[keyof typeof TimetableIssue];

export interface TimetableFinding {
  /** The line, counted from 0. */
  readonly line: number;
  readonly issue: TimetableIssue;
  /** For too fast or too slow: the speed the times give, knots. */
  readonly speedKts?: number;
}

/** Block speeds outside these are not believed (both ends' clocks on one basis). */
export const TimetableSpeed = { maxKts: 520, minKts: 60 } as const;

export interface AirportPosition {
  readonly latitude: number;
  readonly longitude: number;
}

/** Every line the pilot should look at again, in order. */
export function checkTimetable(
  lines: readonly TimetableLine[],
  airport: (ident: string) => AirportPosition | undefined,
): TimetableFinding[] {
  const findings: TimetableFinding[] = [];
  lines.forEach((line, index) => {
    const add = (issue: TimetableIssue, speedKts?: number) =>
      findings.push({ line: index, issue, ...(speedKts === undefined ? {} : { speedKts }) });
    if (line.reading === LineReading.unread) add(TimetableIssue.unread);
    if (line.reading === LineReading.unsure) add(TimetableIssue.unsure);
    const from = line.fromIdent === null ? undefined : airport(line.fromIdent);
    const to = line.toIdent === null ? undefined : airport(line.toIdent);
    if (from === undefined || to === undefined) add(TimetableIssue.noAirport);
    else if (line.fromIdent === line.toIdent) add(TimetableIssue.sameAirport);
    if (line.days !== null && parseDays(line.days) === null) add(TimetableIssue.badDays);
    const departs = line.departs === null ? null : parseTime(line.departs);
    const arrives = line.arrives === null ? null : parseTime(line.arrives);
    if (
      (line.departs !== null && departs === null) ||
      (line.arrives !== null && arrives === null)
    ) {
      add(TimetableIssue.badTime);
    }
    if (from === undefined || to === undefined || departs === null || arrives === null) return;
    if (line.fromIdent === line.toIdent) return;
    // Past midnight: the arrival is on the next day.
    const minutes = (arrives - departs + MinutesPerDay) % MinutesPerDay;
    const speed =
      minutes === 0
        ? Number.POSITIVE_INFINITY
        : greatCircleDistanceNm(from, to) / (minutes / MinutesPerHour);
    if (speed > TimetableSpeed.maxKts)
      add(TimetableIssue.tooFast, Number.isFinite(speed) ? Math.round(speed) : undefined);
    else if (speed < TimetableSpeed.minKts) add(TimetableIssue.tooSlow, Math.round(speed));
  });
  return findings;
}

/** The airport pairs of the read lines, each once in either direction, in order of first line. */
export function timetableRoutes(lines: readonly TimetableLine[]): [string, string][] {
  const seen = new Set<string>();
  const routes: [string, string][] = [];
  for (const line of lines) {
    const { fromIdent: from, toIdent: to } = line;
    if (line.reading === LineReading.unread || from === null || to === null || from === to) {
      continue;
    }
    const key = [from, to].sort().join('-');
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push([from, to]);
  }
  return routes;
}

/** One stop of a multi-stop flight, as printed: arrival and departure times there. */
export interface TimetableStop {
  readonly city: string;
  readonly ident: string | null;
  readonly arrives: string | null;
  readonly departs: string | null;
}

/**
 * A flight number's route down the page ("Lviv – Kyiv – Moscow", layouts 2
 * and 3): its stops in order, and what holds for every leg.
 */
export interface TimetableFlightStops {
  readonly flightNumber: string | null;
  readonly aircraft: string | null;
  readonly days: string | null;
  readonly remarks: string | null;
  readonly reading: LineReading;
  readonly stops: readonly TimetableStop[];
}

/**
 * Each leg of a multi-stop flight as a line of its own, same flight
 * number: from a stop's departure to the next stop's arrival.
 */
export function flightLines(flight: TimetableFlightStops): TimetableLine[] {
  return flight.stops.slice(1).flatMap((to, index): TimetableLine[] => {
    const from = flight.stops[index];
    if (from === undefined) return [];
    return [
      {
        from: from.city,
        fromIdent: from.ident,
        to: to.city,
        toIdent: to.ident,
        flightNumber: flight.flightNumber,
        aircraft: flight.aircraft,
        days: flight.days,
        departs: from.departs,
        arrives: to.arrives,
        fare: null,
        remarks: flight.remarks,
        reading: flight.reading,
      },
    ];
  });
}
