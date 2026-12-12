/**
 * Airline schedules worked out from OpenSky Network's monthly flight lists
 * (flightlist_YYYYMMDD_YYYYMMDD.csv.gz), which the pilot downloads
 * themselves under OpenSky's terms; the app reads them on this computer and
 * passes nothing on.
 *
 * A line is one flight seen: its callsign, aircraft type, the two airports
 * (when OpenSky found them) and when it was first and last seen, in UTC.
 * Airline flights have callsigns of an ICAO airline code and a number
 * ("AUI101"); each callsign and route becomes a flight on the weekdays it
 * was seen, leaving at the time it was most often first seen. That is near
 * the departure, not the timetable's minute.
 */
import type { ScheduleRow } from './flight-schedules';

export const OpenSkySource = {
  name: 'OpenSky Network',
  site: 'https://opensky-network.org',
  /** Where the monthly flight lists are downloaded (2019–2022). */
  dataset: 'https://zenodo.org/records/7923702',
  /** The monthly files, as downloaded or unpacked. */
  file: /^flightlist_\d{8}_\d{8}\.csv(\.gz)?$/iu,
  /** The columns a flight list has. */
  columns: ['callsign', 'typecode', 'origin', 'destination', 'firstseen'],
} as const;

/** A callsign of an airline: an ICAO code and a number. */
const AirlineCallsign = /^([A-Z]{3})(\d[A-Z0-9]*)$/u;
const Airport = /^[A-Z0-9]{3,4}$/u;
const MinutesPerHour = 60;
const MinutesPerDay = 1440;
const MsPerMinute = 60_000;
const TimeDigits = 2;
/** Departure times are taken to five minutes. */
const TimeStepMinutes = 5;
/** A flight seen fewer times is left out: a one-off charter or a diversion. */
export const OpenSkyMinSightings = 2;
const WeekdayNames = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const SundayIndex = 7;

/** A flight list line's fields, by their place in the header. */
export interface OpenSkyColumns {
  readonly callsign: number;
  readonly typecode: number;
  readonly origin: number;
  readonly destination: number;
  readonly firstseen: number;
}

/** The places of the columns in a flight list's header; undefined when it is not one. */
export function openSkyColumns(header: string): OpenSkyColumns | undefined {
  const names = header
    .replace(/^\uFEFF/u, '')
    .split(',')
    .map((name) => name.trim().toLowerCase());
  const place = (name: string): number => names.indexOf(name);
  if (OpenSkySource.columns.some((name) => place(name) < 0)) return undefined;
  return {
    callsign: place('callsign'),
    typecode: place('typecode'),
    origin: place('origin'),
    destination: place('destination'),
    firstseen: place('firstseen'),
  };
}

/**
 * A flight seen more than once. Kept small, since a few years of lists hold
 * millions of them: weekdays as bits, the times and aircraft as flat
 * [value, count, value, count, …] lists.
 */
interface Seen {
  count: number;
  /** Bit d is set when the flight was seen on weekday d (1 Monday … 7 Sunday). */
  days: number;
  /** Five-minute steps of the day (UTC) the flight was first seen, with counts. */
  readonly times: number[];
  /** Aircraft types (numbers from `types`), with counts. */
  readonly aircraft: number[];
}

const StepsPerDay = 288;
/** A value and its count, in the flat lists. */
const PairSize = 2;
const DaysSpan = 8;

/** Adds one to `value`'s count in a flat [value, count, …] list. */
function tally(list: number[], value: number): void {
  for (let index = 0; index < list.length; index += PairSize) {
    if (list[index] === value) {
      list[index + 1] = (list[index + 1] ?? 0) + 1;
      return;
    }
  }
  list.push(value, 1);
}

/** The value with the highest count in a flat [value, count, …] list. */
function mostOf(list: readonly number[]): number | undefined {
  let best: number | undefined;
  let top = 0;
  for (let index = 0; index < list.length; index += PairSize) {
    const count = list[index + 1] ?? 0;
    if (count > top) {
      top = count;
      best = list[index];
    }
  }
  return best;
}

/**
 * Collects the lines of one or more flight lists; then gives schedule
 * rows, one per flight and weekday, as the schedules file has them.
 */
export class OpenSkyFlights {
  /**
   * By "callsign|from|to": a flight seen once is one number (its step, day
   * and aircraft packed together), one seen again a `Seen`.
   */
  private readonly seen = new Map<string, number | Seen>();
  /** Aircraft types by number; 0 is none. */
  private readonly types: string[] = [''];
  private readonly typeNumbers = new Map<string, number>([['', 0]]);
  /** Lines read, and of them airline flights with both airports. */
  lines = 0;
  flights = 0;

  /** One line of a flight list. */
  add(line: string, columns: OpenSkyColumns): void {
    this.lines += 1;
    const fields = line.split(',');
    const callsign = (fields[columns.callsign] ?? '').trim().toUpperCase();
    const from = (fields[columns.origin] ?? '').trim().toUpperCase();
    const to = (fields[columns.destination] ?? '').trim().toUpperCase();
    if (
      !AirlineCallsign.test(callsign) ||
      !Airport.test(from) ||
      !Airport.test(to) ||
      from === to
    ) {
      return;
    }
    const at = Date.parse((fields[columns.firstseen] ?? '').trim());
    if (Number.isNaN(at)) return;
    this.flights += 1;
    const minute = Math.floor(at / MsPerMinute) % MinutesPerDay;
    const step = Math.round(minute / TimeStepMinutes) % StepsPerDay;
    const day = new Date(at).getUTCDay() || SundayIndex;
    const type = this.typeNumber((fields[columns.typecode] ?? '').trim().toUpperCase());
    const key = `${callsign}|${from}|${to}`;
    const kept = this.seen.get(key);
    if (kept === undefined) {
      this.seen.set(key, step + StepsPerDay * (day + DaysSpan * type));
      return;
    }
    const entry = typeof kept === 'number' ? this.unpack(kept) : kept;
    entry.count += 1;
    entry.days |= 1 << day;
    tally(entry.times, step);
    if (type !== 0) tally(entry.aircraft, type);
    if (entry !== kept) this.seen.set(key, entry);
  }

  private typeNumber(type: string): number {
    let number = this.typeNumbers.get(type);
    if (number === undefined) {
      number = this.types.length;
      this.types.push(type);
      this.typeNumbers.set(type, number);
    }
    return number;
  }

  /** A flight seen once, as a `Seen` to add its second sighting to. */
  private unpack(packed: number): Seen {
    const step = packed % StepsPerDay;
    const rest = Math.floor(packed / StepsPerDay);
    const day = rest % DaysSpan;
    const type = Math.floor(rest / DaysSpan);
    return { count: 1, days: 1 << day, times: [step, 1], aircraft: type === 0 ? [] : [type, 1] };
  }

  /**
   * The flights seen at least twice, as schedule rows: the airline named by
   * `name` (its ICAO code when it has no name), times in UTC.
   */
  *rows(name: (code: string) => string): Generator<ScheduleRow> {
    for (const [key, entry] of this.seen) {
      if (typeof entry === 'number' || entry.count < OpenSkyMinSightings) continue;
      const [callsign = '', from = '', to = ''] = key.split('|');
      const code = AirlineCallsign.exec(callsign)?.[1] ?? '';
      const minutes = (mostOf(entry.times) ?? 0) * TimeStepMinutes;
      const departs = `${String(Math.floor(minutes / MinutesPerHour)).padStart(TimeDigits, '0')}:${String(minutes % MinutesPerHour).padStart(TimeDigits, '0')}`;
      const type = mostOf(entry.aircraft);
      const aircraft = type === undefined ? null : (this.types[type] ?? null);
      for (let day = 1; day <= SundayIndex; day += 1) {
        if ((entry.days & (1 << day)) === 0) continue;
        yield {
          airline: name(code),
          from,
          to,
          aircraft,
          departs,
          flightNumber: callsign,
          day: WeekdayNames[day] ?? '',
        };
      }
    }
  }
}
