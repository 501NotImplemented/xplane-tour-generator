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

interface Seen {
  /** Sightings by the five minutes of the day (UTC) the flight was first seen. */
  readonly times: Map<number, number>;
  readonly days: Set<number>;
  readonly aircraft: Map<string, number>;
  count: number;
}

const most = <T>(counts: ReadonlyMap<T, number>): T | undefined =>
  [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];

/**
 * Collects the lines of one or more flight lists; then gives schedule
 * rows, one per flight and weekday, as the schedules file has them.
 */
export class OpenSkyFlights {
  private readonly seen = new Map<string, Seen>();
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
    const key = `${callsign}|${from}|${to}`;
    const entry = this.seen.get(key) ?? {
      times: new Map<number, number>(),
      days: new Set<number>(),
      aircraft: new Map<string, number>(),
      count: 0,
    };
    const minute = Math.floor(at / MsPerMinute) % MinutesPerDay;
    const step = (Math.round(minute / TimeStepMinutes) * TimeStepMinutes) % MinutesPerDay;
    entry.times.set(step, (entry.times.get(step) ?? 0) + 1);
    entry.days.add(new Date(at).getUTCDay() || SundayIndex);
    const type = (fields[columns.typecode] ?? '').trim().toUpperCase();
    if (type !== '') entry.aircraft.set(type, (entry.aircraft.get(type) ?? 0) + 1);
    entry.count += 1;
    this.seen.set(key, entry);
  }

  /**
   * The flights seen at least twice, as schedule rows: the airline named by
   * `name` (its ICAO code when it has no name), times in UTC.
   */
  *rows(name: (code: string) => string): Generator<ScheduleRow> {
    for (const [key, entry] of this.seen) {
      if (entry.count < OpenSkyMinSightings) continue;
      const [callsign = '', from = '', to = ''] = key.split('|');
      const code = AirlineCallsign.exec(callsign)?.[1] ?? '';
      const minutes = most(entry.times) ?? 0;
      const departs = `${String(Math.floor(minutes / MinutesPerHour)).padStart(TimeDigits, '0')}:${String(minutes % MinutesPerHour).padStart(TimeDigits, '0')}`;
      const aircraft = most(entry.aircraft) ?? null;
      for (const day of [...entry.days].sort()) {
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
