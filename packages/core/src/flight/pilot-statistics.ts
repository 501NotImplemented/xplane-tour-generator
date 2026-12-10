/**
 * The pilot's statistics (plan, section 22.1, item 3, slice 2): totals,
 * airports, countries and regions, by aircraft and by year, from X-Plane's
 * own logbook and the application's recorded flights. Local only; no
 * comparison with other pilots.
 *
 * The logbook is the main source. A recorded flight counts too unless the
 * logbook already has it: a line of the same UTC day between the same two
 * airports. Logbook lines have no distance, so theirs is the great-circle
 * distance between the two airports; a recorded flight has its flown track.
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import type { FlightSummary } from './flight-types';
import type { LogbookEntry } from './xplane-logbook';

export interface StatisticsAirport extends GeoPoint {
  readonly isoCountry: string | null;
  readonly isoRegion: string | null;
}

export interface StatisticsGroup {
  readonly name: string;
  readonly flights: number;
  readonly hours: number;
}

export interface PilotStatistics {
  readonly flights: number;
  readonly hours: number;
  readonly landings: number;
  readonly distanceNm: number;
  /** Airports departed from or landed at. */
  readonly airports: number;
  /** Country codes with how many airports in each, most first. */
  readonly countries: readonly { readonly code: string; readonly airports: number }[];
  readonly regions: number;
  /** Most hours first. */
  readonly byAircraft: readonly StatisticsGroup[];
  /** Oldest first. */
  readonly byYear: readonly StatisticsGroup[];
  readonly longest: {
    readonly from: string;
    readonly to: string;
    readonly distanceNm: number;
  } | null;
  /** The first day flown, "2026-03-07"; null without flights. */
  readonly since: string | null;
  /** The visited airports the database knows, for the coverage map. */
  readonly places: readonly {
    readonly ident: string;
    readonly latitude: number;
    readonly longitude: number;
  }[];
  /** Each pair of airports flown between, once (either way), for the coverage map. */
  readonly routes: readonly (readonly [string, string])[];
  /** Where the flights came from: logbook lines, and recorded flights the logbook lacks. */
  readonly sources: { readonly logbook: number; readonly recorded: number };
  /** The pilot's passport: a stamp for every country landed in, the first first. */
  readonly passport: readonly PassportStamp[];
}

/** A country in the passport: where and when the pilot first landed there. */
export interface PassportStamp {
  /** ISO 3166-1 alpha-2. */
  readonly country: string;
  /** The day of the first landing, "2026-03-07"; empty when the logbook has none. */
  readonly day: string;
  /** The airport of the first landing. */
  readonly airport: string;
  readonly landings: number;
  /** Airports landed at in the country. */
  readonly airports: number;
}

type RecordedFlight = Pick<
  FlightSummary,
  'startedAt' | 'aircraft' | 'departure' | 'arrival' | 'distanceNm' | 'airborneSeconds'
>;

interface Flight {
  readonly day: string;
  readonly from: string;
  readonly to: string;
  readonly landed: boolean;
  readonly landings: number;
  readonly hours: number;
  readonly distanceNm: number;
  readonly aircraft: string;
}

const SecondsPerHour = 3600;
const IsoDayLength = 'YYYY-MM-DD'.length;
const IsoYearLength = 'YYYY'.length;
const HoursDecimals = 10;
const Unknown = '?';

const round = (value: number): number => Math.round(value * HoursDecimals) / HoursDecimals;
const ident = (text: string | null): string => (text ?? '').trim().toUpperCase();

function group(flights: readonly Flight[], key: (flight: Flight) => string): StatisticsGroup[] {
  const groups = new Map<string, { flights: number; hours: number }>();
  for (const flight of flights) {
    const name = key(flight);
    const entry = groups.get(name) ?? { flights: 0, hours: 0 };
    groups.set(name, { flights: entry.flights + 1, hours: entry.hours + flight.hours });
  }
  return [...groups].map(([name, entry]) => ({
    name,
    flights: entry.flights,
    hours: round(entry.hours),
  }));
}

export function pilotStatistics(
  entries: readonly LogbookEntry[],
  recorded: readonly RecordedFlight[],
  lookup: (ident: string) => StatisticsAirport | undefined,
): PilotStatistics {
  // Each airport is asked for up to three times; once is enough.
  const asked = new Map<string, StatisticsAirport | undefined>();
  const airport = (code: string): StatisticsAirport | undefined => {
    if (!asked.has(code)) asked.set(code, lookup(code));
    return asked.get(code);
  };
  const between = (from: string, to: string): number => {
    const a = airport(from);
    const b = airport(to);
    return a === undefined || b === undefined || from === to ? 0 : greatCircleDistanceNm(a, b);
  };
  const logged: Flight[] = entries.map((entry) => ({
    day: entry.date,
    from: ident(entry.from),
    to: ident(entry.to),
    landed: entry.landings > 0,
    landings: entry.landings,
    hours: entry.hours,
    distanceNm: entry.landings > 0 ? between(ident(entry.from), ident(entry.to)) : 0,
    aircraft: entry.aircraftType.trim() || Unknown,
  }));
  const inLogbook = new Set(logged.map((flight) => `${flight.day} ${flight.from} ${flight.to}`));
  const extra: Flight[] = recorded
    .map((flight) => ({
      day: flight.startedAt.slice(0, IsoDayLength),
      from: ident(flight.departure),
      to: ident(flight.arrival),
      landed: flight.arrival !== null,
      landings: flight.arrival === null ? 0 : 1,
      hours: flight.airborneSeconds / SecondsPerHour,
      distanceNm: flight.distanceNm,
      aircraft: flight.aircraft?.trim() || Unknown,
    }))
    .filter((flight) => !inLogbook.has(`${flight.day} ${flight.from} ${flight.to}`));
  const flights = [...logged, ...extra];

  const visited = new Set<string>();
  for (const flight of flights) {
    if (flight.from !== '') visited.add(flight.from);
    if (flight.landed && flight.to !== '') visited.add(flight.to);
  }
  const places: { ident: string; latitude: number; longitude: number }[] = [];
  for (const code of [...visited].sort()) {
    const known = airport(code);
    if (known !== undefined)
      places.push({ ident: code, latitude: known.latitude, longitude: known.longitude });
  }
  const placed = new Set(places.map((place) => place.ident));
  const pairs = new Map<string, readonly [string, string]>();
  for (const flight of flights) {
    if (!flight.landed || flight.from === flight.to) continue;
    if (!placed.has(flight.from) || !placed.has(flight.to)) continue;
    const key = [flight.from, flight.to].sort().join(' ');
    if (!pairs.has(key)) pairs.set(key, [flight.from, flight.to]);
  }
  const countries = new Map<string, number>();
  const regions = new Set<string>();
  for (const code of visited) {
    const known = airport(code);
    if (known?.isoCountry)
      countries.set(known.isoCountry, (countries.get(known.isoCountry) ?? 0) + 1);
    if (known?.isoRegion) regions.add(known.isoRegion);
  }
  const passport = passportStamps(flights, airport);
  const longest = flights.reduce<Flight | undefined>(
    (best, flight) =>
      flight.landed && flight.from !== flight.to && flight.distanceNm > (best?.distanceNm ?? 0)
        ? flight
        : best,
    undefined,
  );
  const days = flights
    .map((flight) => flight.day)
    .filter((day) => day !== '')
    .sort();
  return {
    flights: flights.length,
    hours: round(flights.reduce((sum, flight) => sum + flight.hours, 0)),
    landings: flights.reduce((sum, flight) => sum + flight.landings, 0),
    distanceNm: Math.round(flights.reduce((sum, flight) => sum + flight.distanceNm, 0)),
    airports: visited.size,
    countries: [...countries]
      .map(([code, count]) => ({ code, airports: count }))
      .sort((a, b) => b.airports - a.airports || a.code.localeCompare(b.code)),
    regions: regions.size,
    byAircraft: group(flights, (flight) => flight.aircraft).sort(
      (a, b) => b.hours - a.hours || a.name.localeCompare(b.name),
    ),
    byYear: group(flights, (flight) => flight.day.slice(0, IsoYearLength) || Unknown).sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    longest:
      longest === undefined
        ? null
        : { from: longest.from, to: longest.to, distanceNm: Math.round(longest.distanceNm) },
    since: days[0] ?? null,
    places,
    routes: [...pairs.values()],
    sources: { logbook: logged.length, recorded: extra.length },
    passport,
  };
}

/**
 * A stamp for every country landed in (a landing's airport gives the
 * country), in the order the pilot first landed there; a flight without a
 * day comes last.
 */
function passportStamps(
  flights: readonly Flight[],
  airport: (code: string) => StatisticsAirport | undefined,
): PassportStamp[] {
  const ordered = flights
    .map((flight, index) => ({ flight, index }))
    .sort(
      (a, b) =>
        (a.flight.day === '' ? 1 : 0) - (b.flight.day === '' ? 1 : 0) ||
        a.flight.day.localeCompare(b.flight.day) ||
        a.index - b.index,
    );
  const stamps = new Map<
    string,
    { day: string; airport: string; landings: number; airports: Set<string> }
  >();
  for (const { flight } of ordered) {
    if (!flight.landed || flight.to === '') continue;
    const country = airport(flight.to)?.isoCountry;
    if (!country) continue;
    const stamp = stamps.get(country) ?? {
      day: flight.day,
      airport: flight.to,
      landings: 0,
      airports: new Set<string>(),
    };
    stamp.landings += flight.landings;
    stamp.airports.add(flight.to);
    stamps.set(country, stamp);
  }
  return [...stamps].map(([country, stamp]) => ({
    country,
    day: stamp.day,
    airport: stamp.airport,
    landings: stamp.landings,
    airports: stamp.airports.size,
  }));
}
