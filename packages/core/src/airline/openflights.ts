/**
 * Historic airlines (plan, section 22.1, slice 4): OpenFlights' airline,
 * route and airport files. The routes are as of June 2014 and "of
 * historical value only"; they keep airlines that no longer fly
 * (Malév, Air Berlin, Transaero…). License: ODbL 1.0, contents DbCL 1.0; attribution
 * is shown wherever the routes are.
 *
 * Routes name airports by IATA code (ICAO where an airport has none), so
 * airports.dat turns IATA codes into ICAO idents.
 */
import type { Airline, AirlineFlight } from './airline-network';
import { englishCountryName } from '../geo/country-names';
import { csvFields } from './csv';

export const OpenFlightsSource = {
  name: 'OpenFlights',
  site: 'https://openflights.org/data',
  raw: 'https://raw.githubusercontent.com/jpatokal/openflights/master/data/',
  airlines: 'airlines.dat',
  routes: 'routes.dat',
  airports: 'airports.dat',
  license: 'ODbL 1.0',
} as const;

/** OpenFlights writes a missing value as \N. */
const IataLength = 2;
const IcaoLength = 3;
const AirportIataLength = 3;

export { csvFields } from './csv';

const lines = (text: string): string[][] =>
  text
    .split(/\r?\n/u)
    .filter((line) => line.trim() !== '')
    .map(csvFields);

/** A historic airline and OpenFlights' id for it (routes name the airline by id). */
export interface HistoricAirline extends Airline {
  readonly id: string;
}

/**
 * The country of an airlines.dat line; undefined when it names none. A
 * name with a comma written unquoted ("Airpac Airlines, Inc.") shifts the
 * line by one: the callsign then stands where the country should, in
 * capitals ("AIRPAC"), and a few lines hold only "S". Countries are
 * written in mixed case, so a value without a small letter is no country.
 * One country spelt several ways ("Russia", "Russian Federation") gets
 * its one English name.
 */
export function openFlightsCountry(value: string): string | undefined {
  const country = value.trim();
  return /\p{Ll}/u.test(country) ? englishCountryName(country) : undefined;
}

/**
 * airlines.dat: `ID,Name,Alias,IATA,ICAO,Callsign,Country,Active`. The code
 * is the ICAO code, else the IATA code; airlines with neither, and later
 * ones with a code already taken, are left out.
 */
export function parseOpenFlightsAirlines(text: string): HistoricAirline[] {
  const taken = new Set<string>();
  const airlines: HistoricAirline[] = [];
  for (const [id = '', name = '', , rawIata = '', rawIcao = '', , country = ''] of lines(text)) {
    const iata = rawIata.toUpperCase();
    const icao = rawIcao.toUpperCase();
    const validIata = /^[A-Z0-9]+$/u.test(iata) && iata.length === IataLength ? iata : '';
    const validIcao = /^[A-Z]+$/u.test(icao) && icao.length === IcaoLength ? icao : '';
    const code = validIcao === '' ? validIata : validIcao;
    if (code === '' || name === '' || taken.has(code)) continue;
    taken.add(code);
    const place = openFlightsCountry(country);
    airlines.push({
      id,
      code,
      name,
      icao: validIcao,
      iata: validIata,
      ...(place === undefined ? {} : { country: place }),
    });
  }
  return airlines;
}

/** airports.dat: `ID,Name,City,Country,IATA,ICAO,…`, as IATA code → ICAO ident. */
export function openFlightsAirportIdents(text: string): Map<string, string> {
  const idents = new Map<string, string>();
  for (const [, , , , iata = '', icao = ''] of lines(text)) {
    if (iata.length === AirportIataLength && icao !== '') {
      idents.set(iata.toUpperCase(), icao.toUpperCase());
    }
  }
  return idents;
}

/**
 * routes.dat: `Airline,Airline ID,Source,Source ID,Destination,
 * Destination ID,Codeshare,Stops,Equipment`, the airline's rows as flights.
 * Codeshares are left out (another airline flies them). An IATA airport
 * code with no ICAO ident is kept as it is: the route then shows as an
 * unknown airport.
 */
export function parseOpenFlightsRoutes(
  text: string,
  airline: Pick<HistoricAirline, 'id' | 'code'>,
  idents: ReadonlyMap<string, string>,
): AirlineFlight[] {
  return (
    openFlightsRoutesBy(text, idents, airline.id).get(airline.id)?.map(numbered(airline.code)) ?? []
  );
}

/**
 * Every airline's rows of routes.dat at once, by OpenFlights' airline id:
 * one pass over the file, for the facts of the whole list.
 */
export function parseOpenFlightsRoutesByAirline(
  text: string,
  airlines: readonly Pick<HistoricAirline, 'id' | 'code'>[],
  idents: ReadonlyMap<string, string>,
): Map<string, AirlineFlight[]> {
  const byId = openFlightsRoutesBy(text, idents);
  return new Map(
    airlines.map((airline) => [
      airline.code,
      (byId.get(airline.id) ?? []).map(numbered(airline.code)),
    ]),
  );
}

/** Flights get the airline's code and a running number, as a callsign. */
const numbered =
  (code: string) =>
  (flight: AirlineFlight, index: number): AirlineFlight => ({
    ...flight,
    callsign: `${code} ${index + 1}`,
  });

/** The rows by airline id; with `only`, that airline's rows alone. */
function openFlightsRoutesBy(
  text: string,
  idents: ReadonlyMap<string, string>,
  only?: string,
): Map<string, AirlineFlight[]> {
  const ident = (code: string): string => idents.get(code.toUpperCase()) ?? code.toUpperCase();
  const byId = new Map<string, AirlineFlight[]>();
  for (const [, id = '', from = '', , to = '', , codeshare = '', , types = ''] of lines(text)) {
    if (only !== undefined && id !== only) continue;
    if (codeshare.toUpperCase() === 'Y' || from === '' || to === '') continue;
    const equipment = types.split(' ').filter((type) => type !== '' && type !== '\\N');
    const flights = byId.get(id) ?? [];
    flights.push({
      callsign: '',
      airports: [ident(from), ident(to)],
      ...(equipment.length === 0 ? {} : { equipment }),
    });
    byId.set(id, flights);
  }
  return byId;
}
