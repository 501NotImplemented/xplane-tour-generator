/**
 * Routes of historic airlines the open data lacks, from the sources named
 * with them. They join the airline's OpenFlights routes (historic airlines)
 * and give it a base and a route count.
 */
import type { AirlineFlight } from './airline-network';

export interface AirlineRouteAddition {
  /** The airline's ICAO code, as OpenFlights has it. */
  readonly icao: string;
  readonly name: string;
  readonly source: { readonly title: string; readonly url: string; readonly license: string };
  /** Each a flight's airports in order: a return flight is A–B, the way back is the same pair. */
  readonly routes: readonly (readonly string[])[];
}

export const AirlineRouteAdditions: readonly AirlineRouteAddition[] = [
  {
    // Lviv Airlines (Львівські авіалінії), 1993–2011: scheduled flights from Lviv
    // and the charters whose both ends are named.
    icao: 'UKW',
    name: 'Lviv Airlines',
    source: {
      title: 'Львівські авіалінії — Вікіпедія',
      url: 'https://uk.wikipedia.org/wiki/Львівські_авіалінії',
      license: 'CC BY-SA 4.0',
    },
    routes: [
      // Scheduled, from Lviv.
      ['UKLL', 'UKBB'],
      ['UKLL', 'UKKK'],
      ['UKLL', 'UKFF'],
      ['UKLL', 'UKDD'],
      ['UKLL', 'LIRN'],
      ['UKLL', 'LIRA'],
      ['UKLL', 'LIPO'],
      ['UKLL', 'LPPT'],
      ['UKLL', 'LEMD'],
      ['UKLL', 'EPWA'],
      ['UKLL', 'LTBS'],
      ['UKLL', 'UUDD'],
      ['UKLL', 'UUWW'],
      ['UKLL', 'USTR'],
      ['UKLL', 'UGTB'],
      ['UKLL', 'UBBB'],
      // Charters from Chernivtsi, 2008–2009.
      ['UKLN', 'LIME'],
      ['UKLN', 'LIRN', 'LIPE', 'UKLN'],
      ['UKLN', 'LTAI', 'UKCW', 'LTAI', 'UKLN'],
      ['UKLN', 'LIMC'],
      ['UKLN', 'LIPR', 'LIRN'],
      ['UKLN', 'UBBB'],
      ['UKLN', 'LGAV'],
      // Charters from other Ukrainian airports.
      ['UKBB', 'LMML', 'GMMN'],
      ['UKDD', 'OMRK'],
      ['UKDE', 'HECA'],
      ['UKLI', 'LTAI'],
      ['UKKK', 'UKLL', 'LIRN'],
      ['UKLL', 'LDSP'],
      ['UKLL', 'LDRI'],
      ['UKLL', 'LDPL'],
      ['UKLL', 'LYTV'],
    ],
  },
];

const AdditionsByIcao = new Map(AirlineRouteAdditions.map((entry) => [entry.icao, entry]));

/** The added flights of an airline by its ICAO code; empty when none are added. */
export function addedAirlineFlights(icao: string): AirlineFlight[] {
  const addition = AdditionsByIcao.get(icao.toUpperCase());
  if (addition === undefined) return [];
  return addition.routes.map((airports) => ({
    callsign: `${addition.icao} ${airports.join('-')}`,
    airports: [...airports],
  }));
}
