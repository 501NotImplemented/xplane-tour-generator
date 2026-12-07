/**
 * The data of the "Clear customs at the border" rule (plan, section 22,
 * "Border crossing through an airport of entry").
 *
 * - Schengen members, with the date their air borders opened: a flight
 *   between two members on that date needs no border control.
 * - Airports of entry: aerodromes where an international flight may clear
 *   customs and border control, by country, each list with its source. No
 *   open global dataset has them; each country's AIP does (GEN 1.2, AD 1.1,
 *   AD 1.3). A country not listed here is not covered: the rule says so
 *   rather than guessing. Never add an airport without a source.
 */

/** ISO 3166-1 alpha-2 → the day internal air border checks ended, YYYY-MM-DD. */
export const SchengenAirBorders: Readonly<Record<string, string>> = {
  AT: '1997-12-01',
  BE: '1995-03-26',
  BG: '2024-03-31',
  CH: '2009-03-29',
  CZ: '2008-03-30',
  DE: '1995-03-26',
  DK: '2001-03-25',
  EE: '2008-03-30',
  ES: '1995-03-26',
  FI: '2001-03-25',
  FR: '1995-03-26',
  GR: '2000-03-26',
  HR: '2023-03-26',
  HU: '2008-03-30',
  IS: '2001-03-25',
  IT: '1997-10-26',
  LI: '2011-12-19',
  LT: '2008-03-30',
  LU: '1995-03-26',
  LV: '2008-03-30',
  MT: '2008-03-30',
  NL: '1995-03-26',
  NO: '2001-03-25',
  PL: '2008-03-30',
  PT: '1995-03-26',
  RO: '2024-03-31',
  SE: '2001-03-25',
  SI: '2008-03-30',
  SK: '2008-03-30',
};

export interface EntryAirport {
  readonly ident: string;
  readonly name: string;
}

/** The airports of entry of one country, as one source lists them. */
export interface CustomsCountry {
  /** ISO 3166-1 alpha-2 */
  readonly country: string;
  /** What the list comes from: the AIP section and its date or AIRAC. */
  readonly source: string;
  readonly sourceUrl: string;
  /** When the list was last checked against the source, YYYY-MM-DD. */
  readonly checkedOn: string;
  /** Anything a pilot should know (prior notice, a list from before a closure). */
  readonly note?: string;
  readonly airports: readonly EntryAirport[];
}

export const CustomsCountries: readonly CustomsCountry[] = [];
