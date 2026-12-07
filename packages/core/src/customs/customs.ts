/**
 * "Clear customs at the border" (plan, section 22): a leg that crosses an
 * international border leaves from and lands at an airport of entry, unless
 * both countries are in the Schengen area on the day of the flight. A leg
 * crosses a border when its two airports are in different countries; a leg
 * between two airports of one country that passes over another is not
 * caught.
 *
 * The rule is only as good as the lists of airports of entry
 * (customs.constants.ts): where a country has no list, a leg is "not
 * covered", never guessed.
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import { CustomsCountries, SchengenAirBorders, type CustomsCountry } from './customs.constants';

const DayLength = 'YYYY-MM-DD'.length;

export interface CustomsData {
  /** Airport of entry → its country (ISO alpha-2). */
  readonly entry: ReadonlyMap<string, string>;
  /** Countries with a list of airports of entry. */
  readonly covered: ReadonlySet<string>;
}

export function customsData(countries: readonly CustomsCountry[] = CustomsCountries): CustomsData {
  return {
    entry: new Map(
      countries.flatMap((country) =>
        country.airports.map((airport) => [airport.ident, country.country] as const),
      ),
    ),
    covered: new Set(countries.map((country) => country.country)),
  };
}

/** What the rule covers: the Schengen members and the countries with a list, with sources. */
export interface CustomsCoverage {
  readonly schengen: Readonly<Record<string, string>>;
  readonly countries: readonly CustomsCountry[];
}

export function customsCoverage(): CustomsCoverage {
  return { schengen: SchengenAirBorders, countries: CustomsCountries };
}

/** The lists the application ships with. */
export const ShippedCustoms: CustomsData = customsData();

export function inSchengen(country: string | null, at: Date): boolean {
  if (country === null) return false;
  const since = SchengenAirBorders[country.toUpperCase()];
  return since !== undefined && at.toISOString().slice(0, DayLength) >= since;
}

/** A flight between the two countries passes border control. */
export function needsCustoms(from: string | null, to: string | null, at: Date): boolean {
  if (from === null || to === null) return false;
  const a = from.toUpperCase();
  const b = to.toUpperCase();
  return a !== b && !(inSchengen(a, at) && inSchengen(b, at));
}

export function isAirportOfEntry(ident: string, data: CustomsData = ShippedCustoms): boolean {
  return data.entry.has(ident.toUpperCase());
}

export const CustomsStatus = {
  /** No border control on this leg. */
  none: 'none',
  /** Both airports are airports of entry. */
  ok: 'ok',
  /** An airport of a covered country is not an airport of entry. */
  missing: 'missing',
  /** A country of the leg has no list: the rule cannot say. */
  notCovered: 'not-covered',
} as const;
export type CustomsStatus = (typeof CustomsStatus)[keyof typeof CustomsStatus];

export interface CustomsAirport {
  readonly ident: string;
  readonly isoCountry: string | null;
}

export interface CustomsLegCheck {
  readonly status: CustomsStatus;
  /** Airports of the leg that should be airports of entry and are not. */
  readonly missing: readonly string[];
  /** Countries of the leg with no list. */
  readonly notCovered: readonly string[];
}

/** What the rule says about a leg flown on `at`. */
export function checkCustomsLeg(
  from: CustomsAirport,
  to: CustomsAirport,
  at: Date,
  data: CustomsData = ShippedCustoms,
): CustomsLegCheck {
  if (!needsCustoms(from.isoCountry, to.isoCountry, at)) {
    return { status: CustomsStatus.none, missing: [], notCovered: [] };
  }
  const missing: string[] = [];
  const notCovered: string[] = [];
  for (const airport of [from, to]) {
    const country = (airport.isoCountry ?? '').toUpperCase();
    if (!data.covered.has(country)) notCovered.push(country);
    else if (!isAirportOfEntry(airport.ident, data)) missing.push(airport.ident);
  }
  return {
    status:
      missing.length > 0
        ? CustomsStatus.missing
        : notCovered.length > 0
          ? CustomsStatus.notCovered
          : CustomsStatus.ok,
    missing,
    notCovered: [...new Set(notCovered)],
  };
}

type Located = CustomsAirport & GeoPoint;

/**
 * The route with an airport of entry put in wherever a border leg leaves
 * from or lands at an airport that is not one: the one of that country
 * with the shortest detour, taken from `pool` (airports that suit the
 * aircraft). A leg whose country has no list, or no airport of entry in the
 * pool, is left as it is; the route's warnings name it.
 */
export function withCustomsStops<Airport extends Located>(
  route: readonly Airport[],
  pool: readonly Airport[],
  at: Date,
  data: CustomsData = ShippedCustoms,
): { readonly airports: Airport[]; readonly inserted: readonly string[] } {
  const airports = [...route];
  const inserted: string[] = [];
  for (let index = 0; index < airports.length - 1; index += 1) {
    const from = airports[index] as Airport;
    const to = airports[index + 1] as Airport;
    if (!needsCustoms(from.isoCountry, to.isoCountry, at)) continue;
    const exitNeeded = covers(from, data) && !isAirportOfEntry(from.ident, data);
    const entryNeeded = covers(to, data) && !isAirportOfEntry(to.ident, data);
    // Leave first: the next turn of the loop sees the new border leg.
    const exit = exitNeeded ? nearestOnTheWay(pool, from.isoCountry, from, to, data) : undefined;
    const entry =
      exit === undefined && entryNeeded
        ? nearestOnTheWay(pool, to.isoCountry, from, to, data)
        : undefined;
    const stop = exit ?? entry;
    if (stop === undefined) continue;
    airports.splice(index + 1, 0, stop);
    inserted.push(stop.ident);
    // Landing at the new airport of entry: its leg on is domestic.
    if (entry !== undefined) index += 1;
  }
  return { airports, inserted };
}

function covers(airport: CustomsAirport, data: CustomsData): boolean {
  return airport.isoCountry !== null && data.covered.has(airport.isoCountry.toUpperCase());
}

function nearestOnTheWay<Airport extends Located>(
  pool: readonly Airport[],
  country: string | null,
  from: Located,
  to: Located,
  data: CustomsData,
): Airport | undefined {
  let best: { airport: Airport; detour: number } | undefined;
  for (const airport of pool) {
    if (airport.ident === from.ident || airport.ident === to.ident) continue;
    if (data.entry.get(airport.ident) !== country?.toUpperCase()) continue;
    const detour = greatCircleDistanceNm(from, airport) + greatCircleDistanceNm(airport, to);
    if (
      best === undefined ||
      detour < best.detour ||
      (detour === best.detour && airport.ident < best.airport.ident)
    ) {
      best = { airport, detour };
    }
  }
  return best?.airport;
}

/**
 * The stops (not the first or the last airport) that are there for
 * customs: airports of entry next to a leg that passes border control.
 */
export function customsStopIndexes(
  route: readonly CustomsAirport[],
  at: Date,
  data: CustomsData = ShippedCustoms,
): number[] {
  const indexes: number[] = [];
  for (let index = 1; index < route.length - 1; index += 1) {
    const stop = route[index] as CustomsAirport;
    if (!isAirportOfEntry(stop.ident, data)) continue;
    const before = route[index - 1] as CustomsAirport;
    const after = route[index + 1] as CustomsAirport;
    if (
      needsCustoms(before.isoCountry, stop.isoCountry, at) ||
      needsCustoms(stop.isoCountry, after.isoCountry, at)
    ) {
      indexes.push(index);
    }
  }
  return indexes;
}
