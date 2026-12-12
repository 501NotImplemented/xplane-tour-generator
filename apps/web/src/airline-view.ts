/**
 * The Airlines section (plan, section 22.1): an airline's routes as the
 * card lists them and the map draws them, apart from the component so
 * they can be tested without a page.
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  RouteGap,
  ScheduleImportStage,
  boardCity,
  localCountryName,
  type AirlineRoute,
  type ScheduleImportProgress,
} from '@xtour/core';
import type { AirlineNetwork, BoardRef } from './api-client';
import type { DrawnRoute } from './map/route-layers';
import { FullHue, HueHashFactor } from './airline.constants';

/** A route's key: its two airports. */
export const routeKey = (route: Pick<AirlineRoute, 'from' | 'to'>): string =>
  `${route.from}-${route.to}`;

export const GapKeys: Readonly<Record<RouteGap, CommonKey>> = {
  [RouteGap.unknownAirport]: CommonKey.airlinesGapUnknown,
  [RouteGap.closed]: CommonKey.airlinesGapClosed,
  [RouteGap.unsuitable]: CommonKey.airlinesGapUnsuitable,
  [RouteGap.tooLong]: CommonKey.airlinesGapTooLong,
};

/** The routes the class can fly, and those it cannot, each list as the API ordered it. */
export function splitRoutes<Route extends AirlineRoute>(
  routes: readonly Route[],
): {
  readonly flyable: Route[];
  readonly gaps: Route[];
} {
  return {
    flyable: routes.filter((route) => route.gap === null),
    gaps: routes.filter((route) => route.gap !== null),
  };
}

/** The ticked flyable routes on the map, each its own line; undefined when none. */
export function drawnNetwork(
  network: AirlineNetwork,
  unticked: ReadonlySet<string>,
): DrawnRoute | undefined {
  const ticked = splitRoutes(network.routes).flyable.filter(
    (route) => !unticked.has(routeKey(route)),
  );
  if (ticked.length === 0) return undefined;
  const used = new Set(ticked.flatMap((route) => [route.from, route.to]));
  return {
    airports: network.airports.filter((airport) => used.has(airport.ident)),
    legs: [],
    segments: ticked.map((route) => [route.from, route.to] as const),
    key: `airline-${network.airline.code}`,
  };
}

/** The ticked flyable routes, as the airline tour takes them. */
export function tickedRoutes(
  routes: readonly AirlineRoute[],
  unticked: ReadonlySet<string>,
): [string, string][] {
  return splitRoutes(routes)
    .flyable.filter((route) => !unticked.has(routeKey(route)))
    .map((route) => [route.from, route.to]);
}

/** Airports a tour of these routes may start at: the hubs first, then the rest alphabetically. */
export function startAirports(
  routes: readonly (readonly [string, string])[],
  hubs: readonly string[],
): string[] {
  const used = new Set(routes.flat());
  const first = hubs.filter((hub) => used.has(hub));
  return [...first, ...[...used].filter((ident) => !first.includes(ident)).sort()];
}

/** A steady colour for an airline's badge, from its code: the same airline, the same hue. */
export function badgeHue(code: string): number {
  let hash = 0;
  for (const char of code) hash = (hash * HueHashFactor + char.charCodeAt(0)) % FullHue;
  return hash;
}

/**
 * The country filter's choices: each country named in the UI language
 * (the data names them in English) and sorted by that name.
 */
export function countryOptions(
  countries: readonly { readonly country: string; readonly count: number }[],
  language: string,
): { readonly country: string; readonly name: string; readonly count: number }[] {
  const collator = new Intl.Collator(language);
  return countries
    .map((entry) => ({ ...entry, name: localCountryName(entry.country, language) }))
    .sort((a, b) => collator.compare(a.name, b.name));
}

/** How far reading the schedules got, in words: "Reading file 3 of 48: …". */
export function importProgressText(progress: ScheduleImportProgress, t: TFunction): string {
  const values = {
    index: progress.index ?? 0,
    total: progress.total ?? 0,
    file: progress.file ?? '',
  };
  switch (progress.stage) {
    case ScheduleImportStage.unpacking:
      return t(CommonKey.airlinesImportUnpacking, values);
    case ScheduleImportStage.reading:
      return t(CommonKey.airlinesImportReading, values);
    case ScheduleImportStage.saving:
      return t(CommonKey.airlinesImportSaving, values);
    default:
      return '';
  }
}

/**
 * The country the words in the country box name: one of the choices whose
 * name in the UI language they spell, case and accents aside, with or
 * without the count after it; undefined while they name none.
 */
export function countryChoice(
  options: readonly { readonly country: string; readonly name: string }[],
  text: string,
): string | undefined {
  const plain = (value: string) =>
    value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase();
  const typed = plain(text.replace(/\s*\([\d\s\u00a0,.]+\)\s*$/u, ''));
  return options.find((option) => plain(option.name) === typed || plain(option.country) === typed)
    ?.country;
}

/** Boards a network's data line names at most; the rest are counted. */
export const BoardsNamed = 3;

/** A board's name in the UI language: "Чернівці (UKLN): вильоти, зима 2021", or its own title. */
export function boardTitle(board: BoardRef, t: TFunction, language: string): string {
  if ('title' in board) return board.title;
  return t(CommonKey.airlinesBoardTitle, {
    city: boardCity(board.origin, language),
    ident: board.origin,
    season: t(
      board.season === 'summer' ? CommonKey.airlinesSeasonSummer : CommonKey.airlinesSeasonWinter,
    ),
    year: board.year,
  });
}

/** The boards named one after another, the rest as "+n". */
export function boardTitles(boards: readonly BoardRef[], t: TFunction, language: string): string {
  const named = boards.slice(0, BoardsNamed).map((board) => boardTitle(board, t, language));
  return boards.length > BoardsNamed
    ? `${named.join('; ')}; +${boards.length - BoardsNamed}`
    : named.join('; ');
}
