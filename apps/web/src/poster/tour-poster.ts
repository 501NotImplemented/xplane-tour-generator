/**
 * What a tour's poster says: the cover made from the route, in the style of
 * the community tours' own covers (a kicker, a large title, the first line
 * of the description, four figures). Logic only; TourPoster draws it.
 */
import type { AreaOutline } from '@xtour/core';
import type { MapPoint } from '../booklet/booklet-map';

export interface PosterTitle {
  /** The first word, set large. */
  readonly lead: string;
  /** The rest, set smaller below it, in lines. */
  readonly rest: readonly string[];
}

const RestLineChars = 22;
const RestLines = 2;
const LineChars = 52;
const Lines = 2;
const Ellipsis = '…';

/** Words packed into lines of at most `width` characters; the last line cut. */
export function wrapWords(text: string, width: number, lines: number): string[] {
  const words = text.split(/\s+/).filter((word) => word !== '');
  const result: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current === '' ? word : `${current} ${word}`;
    if (next.length <= width) {
      current = next;
      continue;
    }
    if (current !== '') result.push(current);
    current = word;
    if (result.length === lines) break;
  }
  if (result.length < lines && current !== '') result.push(current);
  const cut = result.length === lines && words.join(' ').length > result.join(' ').length;
  return result
    .slice(0, lines)
    .map((line, index) =>
      cut && index === lines - 1 ? `${line.slice(0, width - 1).trimEnd()}${Ellipsis}` : line,
    );
}

/** A title split the way the covers set it: "HUNGARY" over "VFR GRAND TOUR". */
export function posterTitle(name: string): PosterTitle {
  const words = name
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter((word) => word !== '' && word !== '-' && word !== '–');
  const [first = name, ...rest] = words;
  const lead = first.replace(/[:,;.–-]+$/, '');
  return { lead, rest: wrapWords(rest.join(' '), RestLineChars, RestLines) };
}

/** The description's first sentence, in two short lines; Markdown left out. */
export function posterLine(description: string, name = ''): string[] {
  const plain = description
    .replace(/[*_#>`]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
  const sentence = /^[^\n]*?[.!?](\s|$)/.exec(plain)?.[0] ?? plain.split('\n')[0] ?? '';
  // An imported tour often has its name for a description: nothing to add.
  const same = (text: string) => text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (same(sentence) === same(name)) return [];
  return wrapWords(sentence.trim(), LineChars, Lines);
}

/** Minutes as the covers give them: "~8 h", "~45 min". */
export function roughDuration(minutes: number): string {
  const MinutesPerHour = 60;
  if (minutes < MinutesPerHour) return `~${Math.max(1, Math.round(minutes))} min`;
  return `~${Math.round(minutes / MinutesPerHour)} h`;
}

const MaxOutlineSpan = 25;
const OutlineCountries = 2;
const SmallRoute = 0.3;

/**
 * The points the map frames: the country's whole outline when the tour is
 * in one or two countries of a sensible size, the route alone otherwise
 * (a world tour, or Russia).
 */
export function framedPoints(
  stops: readonly MapPoint[],
  outlines: readonly AreaOutline[],
): MapPoint[] {
  if (outlines.length === 0 || outlines.length > OutlineCountries) return [...stops];
  // Only the parts of a country near the route: France without its islands.
  const near = outlines.flatMap((outline) =>
    outline.polygons.filter((polygon) =>
      stops.some((stop) => insideRing(polygon[0] ?? [], stop.longitude, stop.latitude)),
    ),
  );
  const points = near.flatMap((polygon) =>
    (polygon[0] ?? []).map(([longitude, latitude]) => ({ longitude, latitude })),
  );
  if (points.length === 0) return [...stops];
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  const wide = Math.max(
    span(points.map((point) => point.latitude)),
    span(points.map((point) => point.longitude)),
  );
  const route = Math.max(
    span(stops.map((stop) => stop.latitude)),
    span(stops.map((stop) => stop.longitude)),
  );
  // A few strips in a large country: the route fills the map, the country
  // shows around it.
  const lost = route < wide * SmallRoute;
  return wide > MaxOutlineSpan || lost ? [...stops] : [...points, ...stops];
}

/** Ray casting: is the point inside the ring of [longitude, latitude]? */
export function insideRing(
  ring: readonly (readonly [number, number])[],
  longitude: number,
  latitude: number,
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] ?? [0, 0];
    const [xj, yj] = ring[j] ?? [0, 0];
    if (
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi
    )
      inside = !inside;
  }
  return inside;
}

/** The stops named on the map: all of a short tour, every few of a long one. */
export function labelledStops<Stop extends { readonly ident: string }>(
  stops: readonly Stop[],
  most: number,
): Stop[] {
  const unique = stops.filter(
    (stop, index) => stops.findIndex((other) => other.ident === stop.ident) === index,
  );
  if (unique.length <= most) return unique;
  const step = unique.length / most;
  return Array.from({ length: most }, (_, index) => unique[Math.floor(index * step)]).filter(
    (stop): stop is Stop => stop !== undefined,
  );
}
