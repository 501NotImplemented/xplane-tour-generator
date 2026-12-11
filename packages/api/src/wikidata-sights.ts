/**
 * Sights along a leg from Wikidata (CC0): castles, palaces, lakes,
 * mountains and the like with coordinates inside boxes that cover the
 * leg's corridor. Wikidata names them in the UI language, else English;
 * an item without a name in either is left out, and nothing is made up.
 * How well known a sight is comes from how many Wikipedias have an
 * article about it.
 */
import {
  SightClasses,
  SightDensity,
  SightLimit,
  corridorBoxes,
  legSights,
  type GeoBox,
  type GeoPoint,
  type Sight,
  type SightCandidate,
  type SightSize,
} from '@xtour/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FetchJson } from './wikimedia-picture';
import { languagesFor } from './airport-about';

const Sparql = 'https://query.wikidata.org/sparql';
const EntityPrefix = 'http://www.wikidata.org/entity/';
const WikidataPage = 'https://www.wikidata.org/wiki/';
/** A language code safe to put into the query: "uk", "pt-br". */
const LanguageCode = /^[a-z]{2,3}(-[a-z]+)?$/;
const PointLiteral = /^Point\((-?[\d.]+) (-?[\d.]+)\)$/;
const CacheLimit = 300;
const Half = 0.5;
const MillisecondsPerDay = 86_400_000;
/** Degrees are written with six decimals: about 10 cm. */
const CoordinateDecimals = 6;

const point = (longitude: number, latitude: number): string =>
  `"Point(${longitude.toFixed(CoordinateDecimals)} ${latitude.toFixed(CoordinateDecimals)})"^^geo:wktLiteral`;

const boxService = (box: GeoBox): string =>
  `{ SERVICE wikibase:box { ?item wdt:P625 ?coord . ` +
  `bd:serviceParam wikibase:cornerSouthWest ${point(box.west, box.south)} . ` +
  `bd:serviceParam wikibase:cornerNorthEast ${point(box.east, box.north)} . } }`;

/**
 * The query for the sights in one box, named in the languages given, best
 * first. One box a query: a union of boxes took over a minute, a single
 * box about two seconds.
 */
export function sightsQuery(box: GeoBox, languages: readonly string[]): string {
  const safe = languages.filter((language) => LanguageCode.test(language));
  const [first = 'en', second = first] = safe;
  const article = (variable: string, language: string) =>
    `OPTIONAL { ?${variable} schema:about ?item ; schema:isPartOf <https://${language}.wikipedia.org/> . }`;
  return [
    'SELECT ?item ?itemLabel ?kind ?coord ?links ?article ?articleFallback ?height ?length ?area ?elevation WHERE {',
    // In the written order: the box first, then the classes. Left to its
    // optimizer, Wikidata joins every mountain and castle on Earth first (15 s).
    '  hint:Query hint:optimizer "None" .',
    `  ${boxService(box)}`,
    '  ?item wdt:P31 ?kind .',
    `  FILTER(?kind IN (${Object.keys(SightClasses)
      .map((id) => `wd:${id}`)
      .join(', ')}))`,
    '  ?item wikibase:sitelinks ?links .',
    `  FILTER(?links >= ${SightLimit.minSitelinks})`,
    // Sizes in SI units (normalized), for telling the sight from the air.
    ...Object.entries(SizeProperties).map(
      ([variable, property]) =>
        `  OPTIONAL { ?item p:${property}/psn:${property}/wikibase:quantityAmount ?${variable} . }`,
    ),
    `  ${article('article', first)}`,
    `  ${article('articleFallback', second)}`,
    `  SERVICE wikibase:label { bd:serviceParam wikibase:language "${[...new Set(safe)].join(',')}". }`,
    '}',
    `ORDER BY DESC(?links) LIMIT ${SightLimit.queryLimit}`,
  ].join('\n');
}

const value = (binding: unknown, name: string): string | undefined => {
  if (typeof binding !== 'object' || binding === null) return undefined;
  const cell = (binding as Record<string, unknown>)[name];
  if (typeof cell !== 'object' || cell === null) return undefined;
  const text = (cell as Record<string, unknown>).value;
  return typeof text === 'string' && text.trim() !== '' ? text : undefined;
};

/** Wikidata's size properties: height, length, area, elevation above sea level. */
const SizeProperties = {
  height: 'P2048',
  length: 'P2043',
  area: 'P2046',
  elevation: 'P2044',
} as const;

function sizeOf(binding: unknown): { size?: SightSize } {
  const size: { -readonly [K in keyof SightSize]: number } = {};
  const read = (name: keyof typeof SizeProperties) => {
    const number = Number(value(binding, name));
    return Number.isFinite(number) && number > 0 ? number : undefined;
  };
  const height = read('height');
  const length = read('length');
  const area = read('area');
  const elevation = read('elevation');
  if (height !== undefined) size.heightM = height;
  if (length !== undefined) size.lengthM = length;
  if (area !== undefined) size.areaM2 = area;
  if (elevation !== undefined) size.elevationM = elevation;
  return Object.keys(size).length === 0 ? {} : { size };
}

/** The sights of a query answer; rows without a name, place or known class are dropped. */
export function sightsFromAnswer(answer: unknown): SightCandidate[] {
  const results =
    typeof answer === 'object' && answer !== null
      ? (answer as { results?: { bindings?: unknown } }).results?.bindings
      : undefined;
  if (!Array.isArray(results)) return [];
  const found: SightCandidate[] = [];
  for (const binding of results) {
    const item = value(binding, 'item');
    const kindItem = value(binding, 'kind');
    const coordinates = PointLiteral.exec(value(binding, 'coord') ?? '');
    if (item === undefined || kindItem === undefined || coordinates === null) continue;
    const id = item.replace(EntityPrefix, '');
    const name = value(binding, 'itemLabel');
    const kind = SightClasses[kindItem.replace(EntityPrefix, '')];
    // Without a label in the languages asked, Wikidata answers with the item's id.
    if (name === undefined || name === id || kind === undefined) continue;
    found.push({
      id,
      name,
      kind,
      longitude: Number(coordinates[1]),
      latitude: Number(coordinates[2]),
      url: value(binding, 'article') ?? value(binding, 'articleFallback') ?? `${WikidataPage}${id}`,
      sitelinks: Number(value(binding, 'links') ?? 0),
      ...sizeOf(binding),
    });
  }
  return found;
}

/** A box in four. */
export function quarters(box: GeoBox): GeoBox[] {
  const latitude = (box.south + box.north) * Half;
  const longitude = (box.west + box.east) * Half;
  return [
    { south: box.south, west: box.west, north: latitude, east: longitude },
    { south: box.south, west: longitude, north: latitude, east: box.east },
    { south: latitude, west: box.west, north: box.north, east: longitude },
    { south: latitude, west: longitude, north: box.north, east: box.east },
  ];
}

export interface SightCandidates {
  readonly candidates: SightCandidate[];
  /** False when part of the corridor could not be asked: worth asking again later. */
  readonly complete: boolean;
}

/**
 * Everything Wikidata has in the leg's corridor boxes, before the choice.
 * Wikidata is slow now and then over a dense box: one that fails is asked
 * again in quarters, and a quarter that fails too is left out. Fails only
 * when nothing could be asked at all.
 */
export async function findSightCandidates(
  from: GeoPoint,
  to: GeoPoint,
  uiLanguage: string,
  fetchJson: FetchJson,
): Promise<SightCandidates> {
  const languages = languagesFor(uiLanguage.toLowerCase());
  const ask = async (box: GeoBox) => {
    const query = sightsQuery(box, languages);
    return sightsFromAnswer(
      await fetchJson(`${Sparql}?${new URLSearchParams({ query, format: 'json' })}`),
    );
  };
  const candidates: SightCandidate[] = [];
  let answered = 0;
  let failed = 0;
  let lastError: unknown;
  for (const box of corridorBoxes(from, to)) {
    try {
      candidates.push(...(await ask(box)));
      answered += 1;
      continue;
    } catch (error) {
      lastError = error;
    }
    for (const quarter of quarters(box)) {
      try {
        candidates.push(...(await ask(quarter)));
        answered += 1;
      } catch (error) {
        lastError = error;
        failed += 1;
      }
    }
  }
  if (answered === 0 && failed > 0) throw lastError;
  return { candidates, complete: failed === 0 };
}

/** The sights of one leg, in the UI language where Wikidata has it. */
export async function findLegSights(
  from: GeoPoint,
  to: GeoPoint,
  uiLanguage: string,
  fetchJson: FetchJson,
): Promise<Sight[]> {
  const found = await findSightCandidates(from, to, uiLanguage, fetchJson);
  return legSights(from, to, found.candidates);
}

export interface SightsLeg {
  readonly from: GeoPoint & { readonly ident: string };
  readonly to: GeoPoint & { readonly ident: string };
}

/**
 * What Wikidata had for a leg, kept between runs by leg and language: all
 * of it, so a change in how sights are chosen needs no new lookup.
 */
export interface SightStoreEntry {
  readonly fetchedAt: string;
  readonly candidates: readonly SightCandidate[];
}

export interface SightStore {
  read(key: string): Promise<SightStoreEntry | undefined>;
  write(key: string, entry: SightStoreEntry): Promise<void>;
}

/** A file name safe key: idents and a language code only. */
const StoreKey = /^[A-Za-z0-9-]+\|[A-Za-z0-9-]+\|[A-Za-z-]+$/;

/** One JSON file per leg and language in a folder. */
export function folderSightStore(folder: string): SightStore {
  const file = (key: string) => path.join(folder, `${key.replace(/\|/g, '_')}.json`);
  return {
    read: async (key) => {
      if (!StoreKey.test(key)) return undefined;
      try {
        const entry = JSON.parse(await readFile(file(key), 'utf8')) as Partial<SightStoreEntry>;
        return typeof entry.fetchedAt === 'string' && Array.isArray(entry.candidates)
          ? (entry as SightStoreEntry)
          : undefined;
      } catch {
        return undefined;
      }
    },
    write: async (key, entry) => {
      if (!StoreKey.test(key)) return;
      await mkdir(folder, { recursive: true });
      await writeFile(file(key), JSON.stringify(entry), 'utf8');
    },
  };
}

export interface LegSightsOptions {
  readonly fetchJson: FetchJson;
  /** Kept between runs; absent: kept in memory only. */
  readonly store?: SightStore;
  readonly now?: () => Date;
}

/**
 * The lookup, cached per leg and language: in memory for the run and on
 * disk for `SightLimit.cacheDays`, since a leg's first lookup takes
 * seconds. A failed lookup is forgotten, to be tried again.
 */
export function legSightsLookup(
  options: LegSightsOptions,
): (leg: SightsLeg, uiLanguage: string, density?: SightDensity) => Promise<Sight[]> {
  // The candidates are kept; the choice is made for each call, at its density.
  const cache = new Map<string, Promise<readonly SightCandidate[]>>();
  const now = options.now ?? (() => new Date());
  const fresh = async (
    key: string,
    leg: SightsLeg,
    uiLanguage: string,
  ): Promise<readonly SightCandidate[]> => {
    const kept = await options.store?.read(key);
    if (
      kept !== undefined &&
      now().getTime() - Date.parse(kept.fetchedAt) < SightLimit.cacheDays * MillisecondsPerDay
    )
      return kept.candidates;
    const found = await findSightCandidates(leg.from, leg.to, uiLanguage, options.fetchJson);
    if (found.complete)
      await options.store?.write(key, {
        fetchedAt: now().toISOString(),
        candidates: found.candidates,
      });
    return found.candidates;
  };
  return async (leg, uiLanguage, density = SightDensity.normal) => {
    const key = `${leg.from.ident}|${leg.to.ident}|${uiLanguage}`;
    let lookup = cache.get(key);
    if (lookup === undefined) {
      if (cache.size >= CacheLimit) cache.clear();
      lookup = fresh(key, leg, uiLanguage);
      cache.set(key, lookup);
      lookup.catch(() => cache.delete(key));
    }
    return legSights(leg.from, leg.to, await lookup, undefined, density);
  };
}
