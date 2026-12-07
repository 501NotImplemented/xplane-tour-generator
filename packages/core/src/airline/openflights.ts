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
const NoValue = '\\N';
const IataLength = 2;
const IcaoLength = 3;
const AirportIataLength = 3;

/** Fields of a CSV line; quoted fields may hold commas, "" is a quote. */
export function csvFields(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      fields.push(field);
      field = '';
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields.map((value) => (value === NoValue ? '' : value.trim()));
}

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
 * airlines.dat: `ID,Name,Alias,IATA,ICAO,Callsign,Country,Active`. The code
 * is the ICAO code, else the IATA code; airlines with neither, and later
 * ones with a code already taken, are left out.
 */
export function parseOpenFlightsAirlines(text: string): HistoricAirline[] {
  const taken = new Set<string>();
  const airlines: HistoricAirline[] = [];
  for (const [id = '', name = '', , rawIata = '', rawIcao = ''] of lines(text)) {
    const iata = rawIata.toUpperCase();
    const icao = rawIcao.toUpperCase();
    const validIata = /^[A-Z0-9]+$/u.test(iata) && iata.length === IataLength ? iata : '';
    const validIcao = /^[A-Z]+$/u.test(icao) && icao.length === IcaoLength ? icao : '';
    const code = validIcao === '' ? validIata : validIcao;
    if (code === '' || name === '' || taken.has(code)) continue;
    taken.add(code);
    airlines.push({ id, code, name, icao: validIcao, iata: validIata });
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
  const ident = (code: string): string => idents.get(code.toUpperCase()) ?? code.toUpperCase();
  const flights: AirlineFlight[] = [];
  for (const [, id = '', from = '', , to = '', , codeshare = ''] of lines(text)) {
    if (id !== airline.id || codeshare.toUpperCase() === 'Y' || from === '' || to === '') continue;
    flights.push({
      callsign: `${airline.code} ${flights.length + 1}`,
      airports: [ident(from), ident(to)],
    });
  }
  return flights;
}
