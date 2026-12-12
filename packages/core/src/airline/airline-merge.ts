/**
 * One list of airlines from the three sources the app has: today's list
 * (VRS), OpenFlights' historic one (2014) and the pilot's own schedules.
 * An airline found in several is one row that knows where it is in each.
 */

import type { Airline } from './airline-network';

/** Where an airline or a route comes from. */
export const AirlineListSource = {
  current: 'current',
  historic: 'historic',
  schedules: 'schedules',
  /** Airport boards and the pilot's own timetables, by the code in the flight number. */
  board: 'board',
} as const;
export type AirlineListSource = (typeof AirlineListSource)[keyof typeof AirlineListSource];

/** An airline as one source lists it, with what that source knows of it. */
export interface SourceAirline extends Airline {
  readonly base?: string;
  readonly routes?: number;
  readonly hubs?: readonly string[];
  /** The base and routes are OpenFlights' of 2014. */
  readonly factsOf2014?: boolean;
  /** The base is its hub on Wikidata: no routes are known. */
  readonly baseOfWikidata?: boolean;
}

/** The airline's code in each source that has it. */
export type AirlineSources = { readonly [source in AirlineListSource]?: string | undefined };

export interface MergedAirline extends SourceAirline {
  /** Unique in the list: the source and code of the row's first source. */
  readonly id: string;
  readonly sources: AirlineSources;
}

/** Words that say "airline", left out when two names are compared. */
const CommonWords = new Set([
  'air',
  'airline',
  'airlines',
  'airways',
  'aviation',
  'avia',
  'aero',
  'the',
  'de',
  'international',
]);

/** The words of a name that tell airlines apart. */
function nameWords(name: string): Set<string> {
  return new Set(
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word !== '' && !CommonWords.has(word)),
  );
}

/**
 * Whether two names may be one airline: a word in common besides "Air",
 * "Airlines" and the like. A code is reused once an airline is gone, so
 * the historic list joins today's by code only when the names agree.
 */
export function sameAirlineName(a: string, b: string): boolean {
  const words = nameWords(a);
  if (words.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  for (const word of nameWords(b)) if (words.has(word)) return true;
  return false;
}

const IcaoLength = 3;
const IataLength = 2;

const plainName = (name: string): string => name.trim().toLowerCase();

/**
 * The airline code a flight number begins with: ICAO (three letters) or
 * IATA (two characters), as in "AUI101", "PS 101" or "S7 2501"; undefined
 * for a number without one.
 */
export function flightAirlineCode(flightNumber: string): string | undefined {
  const match = /^([A-Z]{3}|[A-Z0-9]{2})\s*\d{1,4}[A-Z]?$/u.exec(flightNumber.trim().toUpperCase());
  const code = match?.[1];
  // Two digits are a number, not an airline.
  return code === undefined || /^\d+$/u.test(code) ? undefined : code;
}

/** An airline code met on the boards, with how many routes they give it. */
export interface BoardAirline {
  readonly code: string;
  readonly routes: number;
}

/**
 * The three lists as one: an airline joins a row by its ICAO code, else
 * its IATA code (when it has no ICAO), else by exactly its name (when it
 * has no code at all). The row is named as today's list names it, else as
 * the schedules, else as 2014. Its base and routes are the schedules',
 * else today's (its own routes, or 2014's or Wikidata's as that list
 * says), else 2014's; its country the first source that names one.
 */
export function mergeAirlineLists(lists: {
  readonly current?: readonly SourceAirline[];
  readonly schedules?: readonly SourceAirline[];
  readonly historic?: readonly SourceAirline[];
  /** Join airlines already listed only: a code alone names no airline. */
  readonly boards?: readonly BoardAirline[];
}): MergedAirline[] {
  interface Row {
    readonly id: string;
    sources: Partial<Record<AirlineListSource, SourceAirline>>;
  }
  const rows: Row[] = [];
  const byIcao = new Map<string, Row>();
  const byIata = new Map<string, Row>();
  const byName = new Map<string, Row>();
  const nameOf = (row: Row): string =>
    (row.sources.current ?? row.sources.schedules ?? row.sources.historic)?.name ?? '';

  const add = (source: AirlineListSource, airline: SourceAirline): void => {
    let row: Row | undefined;
    if (airline.icao !== '') row = byIcao.get(airline.icao);
    else if (airline.iata !== '') row = byIata.get(airline.iata);
    else row = byName.get(plainName(airline.name));
    // Today's list and the schedules are of now; 2014's code may since be another airline's.
    if (
      row !== undefined &&
      (row.sources[source] !== undefined ||
        (source === AirlineListSource.historic && !sameAirlineName(nameOf(row), airline.name)))
    ) {
      row = undefined;
    }
    if (row === undefined) {
      row = { id: `${source}:${airline.code}`, sources: {} };
      rows.push(row);
    }
    row.sources[source] = airline;
    if (airline.icao !== '' && !byIcao.has(airline.icao)) byIcao.set(airline.icao, row);
    if (airline.icao === '' && airline.iata !== '' && !byIata.has(airline.iata)) {
      byIata.set(airline.iata, row);
    }
    const name = plainName(airline.name);
    if (!byName.has(name)) byName.set(name, row);
  };
  for (const airline of lists.current ?? []) add(AirlineListSource.current, airline);
  for (const airline of lists.schedules ?? []) add(AirlineListSource.schedules, airline);
  for (const airline of lists.historic ?? []) add(AirlineListSource.historic, airline);
  const boardOf = new Map<Row, string>();
  for (const board of lists.boards ?? []) {
    const row = board.code.length === IcaoLength ? byIcao.get(board.code) : byIata.get(board.code);
    // By IATA the row may have been keyed by its ICAO: look through the codes.
    const found =
      row ??
      (board.code.length === IataLength
        ? rows.find((entry) =>
            Object.values(entry.sources).some((source) => source?.iata === board.code),
          )
        : undefined);
    if (found !== undefined && !boardOf.has(found)) boardOf.set(found, board.code);
  }

  return rows.map((row) => {
    const { current, schedules, historic } = row.sources;
    const named = current ?? schedules ?? historic;
    const all = [current, schedules, historic].filter(
      (entry): entry is SourceAirline => entry !== undefined,
    );
    const facts: SourceAirline | undefined =
      schedules?.base !== undefined || schedules?.routes !== undefined
        ? schedules
        : current?.base !== undefined || current?.routes !== undefined
          ? current
          : historic?.base !== undefined || historic?.routes !== undefined
            ? { ...historic, factsOf2014: true }
            : undefined;
    const sources: Partial<Record<AirlineListSource, string>> = {};
    if (current !== undefined) sources.current = current.code;
    if (schedules !== undefined) sources.schedules = schedules.code;
    if (historic !== undefined) sources.historic = historic.code;
    const board = boardOf.get(row);
    if (board !== undefined) sources.board = board;
    const country = all.find((entry) => entry.country !== undefined)?.country;
    return {
      id: row.id,
      sources,
      code: named?.code ?? '',
      name: named?.name ?? '',
      icao: all.find((entry) => entry.icao !== '')?.icao ?? '',
      iata: all.find((entry) => entry.iata !== '')?.iata ?? '',
      ...(country === undefined ? {} : { country }),
      ...(facts?.base === undefined ? {} : { base: facts.base }),
      ...(facts?.routes === undefined ? {} : { routes: facts.routes }),
      ...(facts?.hubs === undefined ? {} : { hubs: facts.hubs }),
      ...(facts?.factsOf2014 === true ? { factsOf2014: true } : {}),
      ...(facts?.baseOfWikidata === true ? { baseOfWikidata: true } : {}),
    };
  });
}
