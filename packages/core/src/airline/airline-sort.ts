/**
 * The airline list sorted by a column the pilot clicked: the whole list,
 * before it is cut to a page. An airline without the value comes last
 * whichever way the list runs.
 */
import { localCountryName } from '../geo/country-names';

export const AirlineSort = {
  /** The list's own order (opened first, or most flights first). */
  none: '',
  code: 'code',
  name: 'name',
  country: 'country',
  base: 'base',
  routes: 'routes',
} as const;
export type AirlineSort = (typeof AirlineSort)[keyof typeof AirlineSort];

export interface SortableAirline {
  readonly code: string;
  readonly icao: string;
  readonly iata: string;
  readonly name: string;
  readonly country?: string | undefined;
  readonly base?: string | undefined;
  readonly routes?: number | undefined;
}

/** The code the list shows: ICAO, else IATA; empty when the airline has neither. */
export const shownAirlineCode = (airline: Pick<SortableAirline, 'icao' | 'iata'>): string =>
  airline.icao !== '' ? airline.icao : airline.iata;

/**
 * The airlines sorted by the column, in the language's alphabet (countries
 * by their name in that language); the same list for `AirlineSort.none`.
 */
export function sortAirlines<T extends SortableAirline>(
  airlines: readonly T[],
  sort: AirlineSort,
  descending: boolean,
  language: string,
): T[] {
  if (sort === AirlineSort.none) return [...airlines];
  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  } catch {
    collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  }
  const text = (airline: T): string | undefined => {
    switch (sort) {
      case AirlineSort.code:
        return shownAirlineCode(airline) || undefined;
      case AirlineSort.name:
        return airline.name;
      case AirlineSort.country:
        return airline.country === undefined
          ? undefined
          : localCountryName(airline.country, language);
      case AirlineSort.base:
        return airline.base;
      default:
        return undefined;
    }
  };
  const direction = descending ? -1 : 1;
  const keyed = airlines.map((airline) => ({
    airline,
    text: sort === AirlineSort.routes ? undefined : text(airline),
    number: sort === AirlineSort.routes ? airline.routes : undefined,
  }));
  keyed.sort((a, b) => {
    if (sort === AirlineSort.routes) {
      if (a.number === undefined || b.number === undefined) {
        return Number(a.number === undefined) - Number(b.number === undefined);
      }
      return direction * (a.number - b.number) || collator.compare(a.airline.name, b.airline.name);
    }
    if (a.text === undefined || b.text === undefined) {
      return Number(a.text === undefined) - Number(b.text === undefined);
    }
    return (
      direction * collator.compare(a.text, b.text) ||
      collator.compare(a.airline.name, b.airline.name)
    );
  });
  return keyed.map((entry) => entry.airline);
}
