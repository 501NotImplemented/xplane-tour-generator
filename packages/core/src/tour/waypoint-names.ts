/**
 * Names of the points a leg passes. Other planners save every sight as
 * "POI", so a whole tour reads POI, POI, POI. A point is called by its
 * place where that is known ("Scotch Cap Light", Scotch-Cap), else by a
 * number of its own through the whole tour (POI1, POI2…).
 */
import type { TourWaypoint } from './tour-types';

/** The longest waypoint ident a tour keeps (the API's ident limit). */
export const MaxWaypointIdentLength = 12;
/** Characters a waypoint ident may hold; the rest become dashes. */
const NotIdent = /[^A-Za-z0-9_-]+/g;
/** Idents that only say "a point": POI, POI7, WP3, WPT12. */
const PlainIdent = /^(POI|WPT|WP)\d*$/i;
/** A name cut short keeps its whole words when they are at least this long. */
const MinWholeWords = 3;
const CoordinateDecimals = 5;

/** Freely written text as an ident; '' when nothing of it can be kept. */
export const cleanIdent = (text: string): string =>
  text
    .replace(NotIdent, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MaxWaypointIdentLength)
    .replace(/-+$/, '');

/** A place's name as an ident, cut between words: "Kaligagan Island" → "Kaligagan". */
export function placeIdent(name: string): string {
  const whole = name
    .normalize('NFD')
    .replace(/[\p{M}'’ʻ]/gu, '')
    .replace(NotIdent, '-')
    .replace(/^-+|-+$/g, '');
  if (whole.length <= MaxWaypointIdentLength) return whole;
  const words = whole.slice(0, whole.lastIndexOf('-', MaxWaypointIdentLength));
  return whole.includes('-') && words.length >= MinWholeWords && words.length < whole.length - 1
    ? words.replace(/-+$/, '')
    : cleanIdent(whole);
}

/** Two points with the same key are the same place. */
export const waypointKey = (point: Pick<TourWaypoint, 'latitude' | 'longitude'>): string =>
  `${point.latitude.toFixed(CoordinateDecimals)},${point.longitude.toFixed(CoordinateDecimals)}`;

/** Whether nothing says what the point is: no name, and no ident or only "POI7". */
export const isUnnamedWaypoint = (waypoint: TourWaypoint): boolean =>
  waypoint.action === undefined &&
  (waypoint.name === null || waypoint.name.trim() === '') &&
  (waypoint.ident === null || PlainIdent.test(waypoint.ident));

/** `base`, or `base` with the first number that is not taken, within the length. */
function freeIdent(base: string, taken: (ident: string) => boolean): string {
  if (!taken(base)) return base;
  for (let number = 2; ; number += 1) {
    const suffix = String(number);
    const ident = `${base.slice(0, MaxWaypointIdentLength - suffix.length)}${suffix}`;
    if (!taken(ident)) return ident;
  }
}

/**
 * The waypoints of a tour's legs with idents that tell them apart: no two
 * places share one. Where "POI" or "POI1" repeats, all the POIs are
 * numbered again in the order they are flown; any other ident met again at
 * another place gets a number (LAKE, LAKE2). A place passed twice keeps
 * its one ident. Airports to touch down at, and points without an ident,
 * stay as they are.
 */
export function uniqueWaypoints(
  legs: readonly (readonly TourWaypoint[])[],
): readonly (readonly TourWaypoint[])[] {
  const points = legs
    .flat()
    .filter((point) => point.ident !== null && point.action === undefined)
    .map((point) => ({ ident: point.ident as string, key: waypointKey(point) }));
  const prefixOf = (ident: string): string | undefined =>
    PlainIdent.exec(ident)?.[1]?.toUpperCase();
  // Kinds of plain idents ("POI") of which one stands for two places.
  const placeOf = new Map<string, string>();
  const repeated = new Set<string>();
  for (const { ident, key } of points) {
    const upper = ident.toUpperCase();
    const prefix = prefixOf(ident);
    if (prefix !== undefined && (placeOf.get(upper) ?? key) !== key) repeated.add(prefix);
    placeOf.set(upper, key);
  }
  const counters = new Map<string, number>();
  const owner = new Map<string, string>();
  const chosen = new Map<string, string>();
  for (const leg of legs) {
    for (const point of leg) {
      if (point.action !== undefined && point.ident !== null)
        owner.set(point.ident.toUpperCase(), waypointKey(point));
    }
  }
  const identAt = (ident: string, key: string): string => {
    const prefix = prefixOf(ident);
    const plain = prefix !== undefined && repeated.has(prefix);
    const known = chosen.get(`${plain ? prefix : ident.toUpperCase()} ${key}`);
    if (known !== undefined) return known;
    let next: string;
    if (plain) {
      const number = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, number);
      next = `${prefix}${number}`;
    } else {
      next = freeIdent(ident, (each) => (owner.get(each.toUpperCase()) ?? key) !== key);
    }
    owner.set(next.toUpperCase(), key);
    chosen.set(`${plain ? prefix : ident.toUpperCase()} ${key}`, next);
    return next;
  };
  return legs.map((leg) =>
    leg.map((point) => {
      if (point.ident === null || point.action !== undefined) return point;
      const ident = identAt(point.ident, waypointKey(point));
      return ident === point.ident ? point : { ...point, ident };
    }),
  );
}

/**
 * The idents a leg's points get in a flight plan, no two places alike: a
 * point without one is called by its name, else WP and its number.
 */
export function planIdents(waypoints: readonly TourWaypoint[]): string[] {
  const named = waypoints.map((point, index) => ({
    ...point,
    ident: point.ident ?? (placeIdent(point.name ?? '') || `WP${index + 1}`),
  }));
  return (uniqueWaypoints([named])[0] ?? []).map((point) => point.ident as string);
}

/** A named place near a point, as a lookup gives it. */
export interface NearbyPlace {
  readonly name: string;
  readonly distanceKm: number;
}

/**
 * Names for a tour's unnamed points from the places near each (by
 * `waypointKey`): the closest pair first, each place for one point only.
 * Points left without one are numbered: POI1, POI2…
 */
export function namedWaypoints(
  legs: readonly (readonly TourWaypoint[])[],
  places: ReadonlyMap<string, readonly NearbyPlace[]>,
): readonly (readonly TourWaypoint[])[] {
  const all = legs.flat();
  const unnamed = new Set(all.filter(isUnnamedWaypoint).map(waypointKey));
  const used = new Set(
    all.flatMap((point) => (point.name === null ? [] : [point.name.toLowerCase()])),
  );
  const names = new Map<string, string>();
  const pairs = [...unnamed]
    .flatMap((key) => (places.get(key) ?? []).map((place) => ({ key, ...place })))
    .sort((a, b) => a.distanceKm - b.distanceKm);
  for (const { key, name } of pairs) {
    if (names.has(key) || used.has(name.toLowerCase()) || placeIdent(name) === '') continue;
    names.set(key, name);
    used.add(name.toLowerCase());
  }
  // The points left, in the order they are flown.
  const left = [...unnamed].filter((key) => !names.has(key));
  const numbers = new Map(left.map((key, index) => [key, `POI${index + 1}`]));
  return uniqueWaypoints(
    legs.map((leg) =>
      leg.map((point) => {
        if (!isUnnamedWaypoint(point)) return point;
        const key = waypointKey(point);
        const name = names.get(key);
        return name === undefined
          ? { ...point, ident: numbers.get(key) ?? point.ident }
          : { ...point, ident: placeIdent(name), name };
      }),
    ),
  );
}
