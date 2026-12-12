/**
 * Airline schedules the pilot has as a file (Random Flight Database,
 * randomflightdatabase.fr): a row per flight and weekday with the airline's
 * name, the two airports, the aircraft, the departure time and the flight
 * number. The file is the pilot's own and stays on this computer; the app
 * reads it into flights and timetable lines.
 *
 * The rows name no airline code, so each airline gets one: its ICAO code
 * from the file's airline list, else the letters most of its flight numbers
 * start with, else a made-up one. Times are taken as each airport's local
 * time; the file does not say.
 */
import { LineReading, type TimetableLine } from '../timetable/timetable';
import type { AirlineFlight } from './airline-network';

export const ScheduleSource = {
  name: 'Random Flight Database',
  site: 'https://www.randomflightdatabase.fr',
  /** The schedules inside the program's archive, best first. */
  databases: ['Database.db', 'Database_Flight_Radar.db'],
  /** Airline names with their ICAO code and country. */
  airlineList: 'callsigns.db',
  /** Rows that are not an airline's. */
  notAirlines: ['General Aviation'],
} as const;

/** The weekday names the file writes (French), with English ones too: 1 Monday … 7 Sunday. */
const WeekdayNumbers: Readonly<Record<string, number>> = {
  lundi: 1,
  mardi: 2,
  mercredi: 3,
  jeudi: 4,
  vendredi: 5,
  samedi: 6,
  dimanche: 7,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  sunday: 7,
};

/** A row of the file, as read. */
export interface ScheduleRow {
  readonly airline: string;
  readonly from: string;
  readonly to: string;
  readonly aircraft: string | null;
  readonly departs: string;
  readonly flightNumber: string;
  readonly day: string;
}

/** A flight of an airline: one number, route and time, on its weekdays. */
export interface ScheduledFlight {
  readonly flightNumber: string;
  readonly from: string;
  readonly to: string;
  /** The aircraft type as the file names it ("Airbus A320"). */
  readonly aircraft: string | null;
  /** Departure, "HH:MM" local time. */
  readonly departs: string;
  /** 1 Monday … 7 Sunday, sorted. */
  readonly days: readonly number[];
}

/** An airline of the file and its flights. */
export interface ScheduledAirline {
  readonly name: string;
  readonly flights: readonly ScheduledFlight[];
}

const Ident = /^[A-Z0-9]{3,4}$/u;
const Time = /^(\d{1,2}):(\d{2})$/u;
const HoursPerDay = 24;
const MinutesPerHour = 60;
const TimeDigits = 2;

/** 1…7 for a weekday name; undefined for anything else ("#N/A"). */
export function scheduleWeekday(name: string): number | undefined {
  return WeekdayNumbers[name.trim().toLowerCase()];
}

/** "9:05" as "09:05"; undefined when it is no time of day. */
function clockTime(raw: string): string | undefined {
  const match = Time.exec(raw.trim());
  if (match === null) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours >= HoursPerDay || minutes >= MinutesPerHour) return undefined;
  return `${String(hours).padStart(TimeDigits, '0')}:${String(minutes).padStart(TimeDigits, '0')}`;
}

/** The one seen most often; ties go to the first seen. */
function mostCommon(values: readonly string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best: string | undefined;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

/**
 * The rows grouped by airline, each flight once with all its weekdays.
 * Rows with an airport that is no ident, a time that is no time or a day
 * that is no weekday are left out, as are rows of no airline.
 */
export function scheduledAirlines(rows: Iterable<ScheduleRow>): ScheduledAirline[] {
  const byAirline = new Map<
    string,
    Map<
      string,
      { flight: Omit<ScheduledFlight, 'days' | 'aircraft'>; days: Set<number>; aircraft: string[] }
    >
  >();
  const notAirlines = new Set<string>(ScheduleSource.notAirlines);
  for (const row of rows) {
    const name = row.airline.trim();
    const from = row.from.trim().toUpperCase();
    const to = row.to.trim().toUpperCase();
    const departs = clockTime(row.departs);
    const day = scheduleWeekday(row.day);
    if (name === '' || notAirlines.has(name)) continue;
    if (!Ident.test(from) || !Ident.test(to) || from === to) continue;
    if (departs === undefined || day === undefined) continue;
    const flightNumber = row.flightNumber.trim().toUpperCase();
    const key = `${flightNumber}|${from}|${to}|${departs}`;
    let flights = byAirline.get(name);
    if (flights === undefined) {
      flights = new Map();
      byAirline.set(name, flights);
    }
    let entry = flights.get(key);
    if (entry === undefined) {
      entry = { flight: { flightNumber, from, to, departs }, days: new Set(), aircraft: [] };
      flights.set(key, entry);
    }
    entry.days.add(day);
    const aircraft = row.aircraft?.trim();
    if (aircraft !== undefined && aircraft !== '') entry.aircraft.push(aircraft);
  }
  return [...byAirline]
    .map(([name, flights]) => ({
      name,
      flights: [...flights.values()].map(({ flight, days, aircraft }) => ({
        ...flight,
        aircraft: mostCommon(aircraft) ?? null,
        days: [...days].sort((a, b) => a - b),
      })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const IcaoPrefix = /^([A-Z]{3})\d/u;
/** Most flight numbers must start with the same letters for them to be the airline's code. */
const PrefixShare = 0.5;

/** The ICAO letters most of the flight numbers start with ("DLH491" → DLH). */
export function flightNumberPrefix(numbers: readonly string[]): string | undefined {
  const prefixes = numbers.flatMap((number) => IcaoPrefix.exec(number)?.[1] ?? []);
  const best = mostCommon(prefixes);
  if (best === undefined) return undefined;
  const count = prefixes.filter((prefix) => prefix === best).length;
  return count >= numbers.length * PrefixShare ? best : undefined;
}

/** The flights as the airline network reads them: a callsign and its airports. */
export function scheduleNetworkFlights(flights: readonly ScheduledFlight[]): AirlineFlight[] {
  return flights.map((flight) => ({
    callsign: flight.flightNumber,
    airports: [flight.from, flight.to],
  }));
}

/** The flights as timetable lines: a leg flies on the days and at the time given. */
export function scheduleTimetableLines(flights: readonly ScheduledFlight[]): TimetableLine[] {
  return flights.map((flight) => ({
    from: flight.from,
    to: flight.to,
    fromIdent: flight.from,
    toIdent: flight.to,
    flightNumber: flight.flightNumber === '' ? null : flight.flightNumber,
    aircraft: flight.aircraft,
    days: flight.days.join(','),
    departs: flight.departs,
    arrives: null,
    fare: null,
    remarks: null,
    reading: LineReading.sure,
  }));
}
