/**
 * Airline routes (plan, section 22.1): an airline's network from VRS
 * standing-data (CC0), flight numbers seen by the community with the
 * airports they fly. A flight number keeps its route with no "last seen"
 * date, so old and charter routes stay in; the network is narrowed to the
 * airline's hubs by default and the pilot unticks what they do not want.
 *
 * A route is an airport pair: A\u2192B and B\u2192A are one route.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';
import { fitsAircraft } from '../generator/airport-suitability';
import {
  AircraftClasses,
  AircraftClassId,
  type AircraftClass,
} from '../generator/generator.constants';
import type { GeneratorAirport } from '../generator/generator-types';
import { equipmentClasses } from './aircraft-types';
import { csvFields } from './csv';

export interface Airline {
  /** The code VRS files the airline under: ICAO, else IATA. */
  readonly code: string;
  readonly name: string;
  readonly icao: string;
  readonly iata: string;
  /** The country it is registered in, in English, where the data says. */
  readonly country?: string | undefined;
}

/** What the airline list shows of a network already downloaded. */
export interface AirlineFacts {
  /** The busiest airport; undefined with no routes. */
  readonly base: string | undefined;
  /** Airport pairs flown, either way counted once. */
  readonly routes: number;
}

/** One flight number and the airports it flies, in order. */
export interface AirlineFlight {
  readonly callsign: string;
  readonly airports: readonly string[];
  /** IATA aircraft type codes flown on it (OpenFlights); absent: not known (VRS). */
  readonly equipment?: readonly string[] | undefined;
}

export interface AirlinePair {
  /** The two airports, in alphabetical order. */
  readonly from: string;
  readonly to: string;
  /** Flight numbers that fly it (either way). */
  readonly flights: readonly string[];
  /** IATA aircraft types flown on it, when the source names them. */
  readonly equipment?: readonly string[] | undefined;
}

export const RouteGap = {
  /** An airport the database does not know. */
  unknownAirport: 'unknown-airport',
  closed: 'closed',
  /** A runway too short or unusable for the aircraft class. */
  unsuitable: 'unsuitable',
  /** Longer than the aircraft class flies in one leg. */
  tooLong: 'too-long',
} as const;
export type RouteGap = (typeof RouteGap)[keyof typeof RouteGap];

export interface AirlineRoute extends AirlinePair {
  readonly distanceNm: number | null;
  /** Why the route cannot be flown with the class; null when it can. */
  readonly gap: RouteGap | null;
  /** Through one of the airline's hubs. */
  readonly viaHub: boolean;
  /** The aircraft the airline would fly it with (routeFleetClass); null: none. */
  readonly fleetClass: AircraftClassId | null;
}

export const AirlineLimit = {
  /** A hub has at least this share of the busiest airport's routes. */
  hubShare: 0.4,
  /** And at least this many routes. */
  minHubRoutes: 5,
} as const;

/** A route has a departure and at least one more airport. */
const MinRouteAirports = 2;

/** CSV fields of one line (VRS files quote nothing; a stray BOM is dropped). */
/** A byte order mark some files start with. */
const ByteOrderMark = 0xfeff;
const fields = (line: string): string[] =>
  csvFields((line.charCodeAt(0) === ByteOrderMark ? line.slice(1) : line).trim());

/** Lines after the header, empty ones skipped. */
function rows(text: string): string[][] {
  return text
    .split(/\r?\n/u)
    .slice(1)
    .filter((line) => line.trim() !== '')
    .map(fields);
}

/** `airlines/schema-01/airlines.csv`: Code,Name,ICAO,IATA,… */
export function parseVrsAirlines(text: string): Airline[] {
  return rows(text)
    .filter(([code, name]) => code !== undefined && code !== '' && name !== undefined)
    .map(([code = '', name = '', icao = '', iata = '']) => ({ code, name, icao, iata }));
}

/** `routes/schema-01/<L>/<code>-*.csv`: Callsign,Code,Number,AirlineCode,AirportCodes */
export function parseVrsRoutes(text: string): AirlineFlight[] {
  return rows(text).flatMap(([callsign = '', , , , codes = '']) => {
    const airports = codes
      .split('-')
      .map((code) => code.trim().toUpperCase())
      .filter((code) => code !== '');
    return callsign === '' || airports.length < MinRouteAirports ? [] : [{ callsign, airports }];
  });
}

/** Every airport pair the flights fly, each once, with the flights that fly it. */
export function airlinePairs(flights: readonly AirlineFlight[]): AirlinePair[] {
  const pairs = new Map<
    string,
    { from: string; to: string; flights: Set<string>; equipment: Set<string> }
  >();
  for (const flight of flights) {
    for (let index = 1; index < flight.airports.length; index += 1) {
      const a = flight.airports[index - 1] ?? '';
      const b = flight.airports[index] ?? '';
      if (a === b) continue;
      const [from, to] = a < b ? [a, b] : [b, a];
      const key = `${from}-${to}`;
      const pair = pairs.get(key) ?? {
        from,
        to,
        flights: new Set<string>(),
        equipment: new Set<string>(),
      };
      pair.flights.add(flight.callsign);
      for (const type of flight.equipment ?? []) pair.equipment.add(type);
      pairs.set(key, pair);
    }
  }
  return [...pairs.values()]
    .map((pair) => ({
      from: pair.from,
      to: pair.to,
      flights: [...pair.flights].sort(),
      ...(pair.equipment.size === 0 ? {} : { equipment: [...pair.equipment].sort() }),
    }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
}

/** The airline's hubs: the airports with the most routes, busiest first. */
export function airlineHubs(
  pairs: readonly AirlinePair[],
  share: number = AirlineLimit.hubShare,
): string[] {
  const counts = new Map<string, number>();
  for (const pair of pairs) {
    counts.set(pair.from, (counts.get(pair.from) ?? 0) + 1);
    counts.set(pair.to, (counts.get(pair.to) ?? 0) + 1);
  }
  const most = Math.max(0, ...counts.values());
  const least = Math.max(AirlineLimit.minHubRoutes, most * share);
  return [...counts.entries()]
    .filter(([, count]) => count >= least)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([ident]) => ident);
}

/** Why the class cannot fly between the two airports; null when it can. */
function gapOf(
  a: GeneratorAirport | undefined,
  b: GeneratorAirport | undefined,
  aircraft: AircraftClass,
): RouteGap | null {
  if (a === undefined || b === undefined) return RouteGap.unknownAirport;
  if (a.closed || b.closed) return RouteGap.closed;
  if (!fitsAircraft(a, aircraft) || !fitsAircraft(b, aircraft)) return RouteGap.unsuitable;
  if (greatCircleDistanceNm(a, b) > aircraft.legNm.max) return RouteGap.tooLong;
  return null;
}

/**
 * The routes with their distance, whether they pass a hub and why the
 * class cannot fly one. With `hubsOnly`, only the routes through a hub.
 */
export function airlineRoutes(
  pairs: readonly AirlinePair[],
  options: {
    readonly airport: (ident: string) => GeneratorAirport | undefined;
    /** Undefined: each route with its own aircraft, as the airline's fleet. */
    readonly aircraft: AircraftClass | undefined;
    readonly hubs: readonly string[];
    readonly hubsOnly: boolean;
  },
): AirlineRoute[] {
  const hubs = new Set(options.hubs);
  return pairs.flatMap((pair) => {
    const viaHub = hubs.has(pair.from) || hubs.has(pair.to);
    if (options.hubsOnly && !viaHub) return [];
    const a = options.airport(pair.from);
    const b = options.airport(pair.to);
    const fleetClass = routeFleetClass(a, b, pair.equipment);
    return [
      {
        ...pair,
        distanceNm: a === undefined || b === undefined ? null : greatCircleDistanceNm(a, b),
        gap:
          options.aircraft !== undefined
            ? gapOf(a, b, options.aircraft)
            : fleetClass === null
              ? gapOf(a, b, AircraftClasses[AircraftClassId.jet])
              : null,
        viaHub,
        fleetClass,
      },
    ];
  });
}

/** The classes an airline's network is matched against: landplanes that fly schedules. */
const FleetClasses: readonly AircraftClassId[] = [
  AircraftClassId.stol,
  AircraftClassId.lightPiston,
  AircraftClassId.turboprop,
  AircraftClassId.regionalTurboprop,
  AircraftClassId.jet,
];

/**
 * The aircraft an airline would fly a route with. When the source names the
 * types flown on it (OpenFlights), the largest of their classes that can
 * fly it; otherwise, or when none can, the largest class that flies it at a
 * leg length it is made for (an airliner over 200 NM, a regional turboprop
 * over 100 NM, and so on down), else the largest that flies it at all;
 * null when none does. Different routes of one airline get different
 * aircraft, as its fleet has.
 */
export function routeFleetClass(
  a: GeneratorAirport | undefined,
  b: GeneratorAirport | undefined,
  equipment: readonly string[] = [],
): AircraftClassId | null {
  if (a === undefined || b === undefined) return null;
  const distance = greatCircleDistanceNm(a, b);
  // An airliner flies long-haul too: a jet is not held to its usual longest leg.
  const flying = [...FleetClasses].reverse().filter((id) => {
    const gap = gapOf(a, b, AircraftClasses[id]);
    return gap === null || (id === AircraftClassId.jet && gap === RouteGap.tooLong);
  });
  const typed = equipmentClasses(equipment);
  return (
    flying.find((id) => typed.includes(id)) ??
    flying.find((id) => distance >= AircraftClasses[id].legNm.min) ??
    flying[0] ??
    null
  );
}

/** Airlines with more routes than one file holds are split by the first digit. */
const VrsSplitFiles = 10;

/** VRS standing-data, where its files are served from (CC0 1.0). */
export const VrsSource = {
  name: 'VRS standing-data',
  site: 'https://github.com/vradarserver/standing-data',
  raw: 'https://github.com/vradarserver/standing-data/raw/refs/heads/main/',
  airlines: 'airlines/schema-01/airlines.csv',
  license: 'CC0 1.0',
} as const;

/** The files of an airline's routes: one file, or else up to ten split by the first digit. */
export function vrsRoutePaths(code: string): { readonly all: string; readonly split: string[] } {
  const base = `routes/schema-01/${code.charAt(0).toUpperCase()}/${code}`;
  return {
    all: `${base}-all.csv`,
    split: Array.from({ length: VrsSplitFiles }, (_, digit) => `${base}-${digit}.csv`),
  };
}

/** An airport ident in a pasted list: letters and digits, as X-Plane names fields. */
const ListIdent = /^[A-Z0-9]{3,7}$/u;

/**
 * The pilot's own route list (plan, section 22.1, slice 4): one route per
 * line, airports joined by "-", ",", ";", ">", "\u2192" or spaces; a line with
 * more airports is a multi-stop route, each leg a route. Lines that are not
 * airports (a CSV header, a note) are skipped and their numbers returned.
 */
export function parseRouteList(text: string): {
  readonly routes: [string, string][];
  readonly skippedLines: number[];
} {
  const routes: [string, string][] = [];
  const skippedLines: number[] = [];
  text.split(/\r?\n/u).forEach((line, index) => {
    if (line.trim() === '' || line.trim().startsWith('#')) return;
    const idents = line
      .replace(/^\uFEFF/u, '')
      .split(/[\s,;>\u2192-]+/u)
      .map((part) => part.trim().toUpperCase())
      .filter((part) => part !== '');
    if (idents.length < MinRouteAirports || !idents.every((ident) => ListIdent.test(ident))) {
      skippedLines.push(index + 1);
      return;
    }
    for (let at = 1; at < idents.length; at += 1) {
      const from = idents[at - 1] ?? '';
      const to = idents[at] ?? '';
      if (from !== to) routes.push([from, to]);
    }
  });
  return { routes, skippedLines };
}

/** The base and the number of routes of an airline's flights. */
export function airlineFacts(flights: readonly AirlineFlight[]): AirlineFacts {
  const pairs = airlinePairs(flights);
  return { base: airlineHubs(pairs)[0], routes: pairs.length };
}
