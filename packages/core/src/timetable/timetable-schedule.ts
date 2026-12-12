/**
 * Flying a timetable as printed (plan, section 22.1, "Timetables in many
 * formats", slice 5): a leg that a timetable line flies leaves on the next
 * day that flight operates, at the printed time, and lands at the printed
 * arrival; the other legs (positioning) follow on after a turnaround.
 *
 * The app has no time-zone data: Moscow time is UTC+3 (the Soviet
 * timetables' clock), and a local time is taken in the zone of the
 * airport's longitude (15° an hour), an approximation the briefing says.
 */
import type { TimetableFlight } from '../tour/tour-types';
import { parseDays, parseTime, TimeBasis, type TimetableLine } from './timetable';

const MsPerMinute = 60_000;
const MinutesPerHour = 60;
const HoursPerDay = 24;
const MinutesPerDay = HoursPerDay * MinutesPerHour;
const DegreesPerHour = 15;
const MoscowOffsetHours = 3;
const MoscowOffsetMinutes = MoscowOffsetHours * MinutesPerHour;
/** A flight is looked for this many days ahead before the leg is left as planned. */
const SearchDays = 14;
const TurnaroundMinutes = 45;
const DaysPerWeek = 7;

export interface TimetableLeg {
  readonly from: string;
  readonly to: string;
  /** The leg's flying time as planned, minutes: used when no line gives an arrival. */
  readonly minutes: number;
}

export interface TimetableLegTime {
  readonly departAt: Date;
  readonly arriveAt: Date;
  readonly minutes: number;
  /** The timetable line it flies; undefined: a leg the timetable does not have. */
  readonly line?: number;
}

/** Minutes east of UTC of the printed times at an airport. */
export function timetableOffsetMinutes(basis: TimeBasis, longitude: number): number {
  if (basis === TimeBasis.moscow) return MoscowOffsetMinutes;
  if (basis === TimeBasis.utc) return 0;
  return Math.round(longitude / DegreesPerHour) * MinutesPerHour;
}

/** 1 Monday … 7 Sunday of a UTC instant shifted into a zone. */
function weekday(localMs: number): number {
  const day = new Date(localMs).getUTCDay();
  return day === 0 ? DaysPerWeek : day;
}

/**
 * Each leg's times in order, from `start`: by the timetable where a line
 * flies it, else straight after the previous leg.
 */
export function timetableSchedule(
  legs: readonly TimetableLeg[],
  lines: readonly TimetableLine[],
  basis: TimeBasis,
  start: Date,
  longitude: (ident: string) => number | undefined,
): TimetableLegTime[] {
  const times: TimetableLegTime[] = [];
  let ready = start.getTime();
  for (const leg of legs) {
    const found = flight(leg, lines, basis, ready, longitude);
    const next = found ?? {
      departAt: new Date(ready),
      arriveAt: new Date(ready + leg.minutes * MsPerMinute),
      minutes: leg.minutes,
    };
    times.push(next);
    ready = next.arriveAt.getTime() + TurnaroundMinutes * MsPerMinute;
  }
  return times;
}

/** The first flight of a line for this leg at or after `ready`. */
function flight(
  leg: TimetableLeg,
  lines: readonly TimetableLine[],
  basis: TimeBasis,
  ready: number,
  longitude: (ident: string) => number | undefined,
): TimetableLegTime | undefined {
  const fromLongitude = longitude(leg.from);
  const toLongitude = longitude(leg.to);
  if (fromLongitude === undefined || toLongitude === undefined) return undefined;
  const fromOffset = timetableOffsetMinutes(basis, fromLongitude) * MsPerMinute;
  const toOffset = timetableOffsetMinutes(basis, toLongitude) * MsPerMinute;
  let best: TimetableLegTime | undefined;
  lines.forEach((line, index) => {
    if (line.fromIdent !== leg.from || line.toIdent !== leg.to || line.departs === null) return;
    const departs = parseTime(line.departs);
    if (departs === null) return;
    const days = line.days === null ? null : parseDays(line.days);
    const localReady = ready + fromOffset;
    // Floored: before 1970 the instant is negative.
    const dayMs = MinutesPerDay * MsPerMinute;
    const firstDay = Math.floor(localReady / dayMs) * dayMs;
    for (let day = 0; day <= SearchDays; day += 1) {
      const localDepart = firstDay + (day * MinutesPerDay + departs) * MsPerMinute;
      if (localDepart < localReady) continue;
      if (days !== null && !days.includes(weekday(localDepart))) continue;
      const departAt = localDepart - fromOffset;
      const arrives = line.arrives === null ? null : parseTime(line.arrives);
      let arriveAt = departAt + leg.minutes * MsPerMinute;
      if (arrives !== null) {
        const localArrive = firstDay + (day * MinutesPerDay + arrives) * MsPerMinute;
        arriveAt = localArrive - toOffset;
        // Past midnight: the next day.
        while (arriveAt <= departAt) arriveAt += MinutesPerDay * MsPerMinute;
      }
      if (best === undefined || departAt < best.departAt.getTime()) {
        best = {
          departAt: new Date(departAt),
          arriveAt: new Date(arriveAt),
          minutes: Math.round((arriveAt - departAt) / MsPerMinute),
          line: index,
        };
      }
      return;
    }
  });
  return best;
}

/**
 * A leg's timetable flight in one line, as printed: "№ 105 · еж. ·
 * 7-45 – 9-15 · 12 руб." (the reader's own words are not needed).
 */
export function timetableFlightSummary(flight: TimetableFlight): string {
  const times = [flight.departs, flight.arrives].filter((time) => time !== null).join(' – ');
  const fare =
    flight.fare === null ? null : [flight.fare, flight.currency].filter(Boolean).join(' ');
  return [
    flight.flightNumber === null ? null : `№ ${flight.flightNumber}`,
    flight.days,
    times,
    flight.aircraft ?? null,
    fare,
  ]
    .filter((part) => part !== null && part !== '')
    .join(' · ');
}
