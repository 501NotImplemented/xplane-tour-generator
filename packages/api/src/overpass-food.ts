/**
 * Places to eat near a field from OpenStreetMap (ODbL), through the
 * Overpass API: looked up only when the pilot asks, kept on disk for
 * `FoodLimit.cacheDays` per field and language. A failed lookup is not
 * kept, to be tried again.
 */
import {
  EateryKind,
  FoodLimit,
  fieldEateries,
  type FieldFood,
  type GeoPoint,
  type OverpassElement,
} from '@xtour/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FetchJson } from './wikimedia-picture';

/**
 * The main public Overpass instance (wiki.openstreetmap.org, "Overpass API").
 * It is often busy: an answer takes 30--50 s, or comes as 502 or 504, so a
 * failed request is made again, after a pause. Of the other public instances checked
 * 2026-12-11, kumi.systems and private.coffee answered with an error page
 * and the one left is a Russian company's, not used.
 */
export const OverpassInterpreter = 'https://overpass-api.de/api/interpreter';
export const OverpassAttempts = 3;
/** The pause before asking again: a quick 502 means the instance is full. */
const RetryPauseMs = 3000;
/** The time to wait for an answer: the main instance is slow when busy. */
export const OverpassTimeoutMs = 60_000;
/** Meters in a degree of latitude, near enough for a box around a field. */
const MetersPerDegree = 111_320;
/** Overpass's own time limit for the query, in seconds. */
const QueryTimeoutSeconds = 25;
const CoordinateDecimals = 6;
const HalfTurnDegrees = 180;
const MillisecondsPerDay = 86_400_000;
const CacheLimit = 200;
/** A file name safe key: an ident and a language code. */
const StoreKey = /^[A-Za-z0-9-]+\|[A-Za-z-]+$/;

/** The Overpass QL query for named places to eat around a point. */
export function foodQuery(field: GeoPoint): string {
  // A box is quicker for Overpass than "around"; the distance is measured after.
  const north = FoodLimit.radiusMeters / MetersPerDegree;
  const east = north / Math.cos((field.latitude * Math.PI) / HalfTurnDegrees);
  const box = [
    field.latitude - north,
    field.longitude - east,
    field.latitude + north,
    field.longitude + east,
  ]
    .map((value) => value.toFixed(CoordinateDecimals))
    .join(',');
  const kinds = Object.values(EateryKind).join('|');
  return `[out:json][timeout:${QueryTimeoutSeconds}][bbox:${box}];nwr["amenity"~"^(${kinds})$"]["name"];out center;`;
}

/** Asks Overpass, again after a pause when an answer is a failure. */
async function askOverpass(
  fetchJson: FetchJson,
  query: string,
  pauseMs: number,
): Promise<readonly OverpassElement[]> {
  let failure: unknown;
  for (let attempt = 0; attempt < OverpassAttempts; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
    try {
      const answer = (await fetchJson(
        `${OverpassInterpreter}?${new URLSearchParams({ data: query })}`,
      )) as {
        readonly elements?: readonly OverpassElement[];
      };
      if (Array.isArray(answer.elements)) return answer.elements;
      failure = new Error('no elements from Overpass');
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export interface FoodStore {
  read(key: string): Promise<FieldFood | undefined>;
  write(key: string, entry: FieldFood): Promise<void>;
}

/** One JSON file per field and language in a folder. */
export function folderFoodStore(folder: string): FoodStore {
  const file = (key: string) => path.join(folder, `${key.replace(/\|/g, '_')}.json`);
  return {
    read: async (key) => {
      if (!StoreKey.test(key)) return undefined;
      try {
        const entry = JSON.parse(await readFile(file(key), 'utf8')) as Partial<FieldFood>;
        return typeof entry.fetchedAt === 'string' && Array.isArray(entry.eateries)
          ? (entry as FieldFood)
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

export interface FieldFoodOptions {
  readonly fetchJson: FetchJson;
  readonly store?: FoodStore;
  readonly now?: () => Date;
  /** Tests set it to 0. */
  readonly retryPauseMs?: number;
}

/** The lookup: a field (ident and position) and the UI language to its places to eat. */
export function fieldFoodLookup(
  options: FieldFoodOptions,
): (field: GeoPoint & { readonly ident: string }, language: string) => Promise<FieldFood> {
  const cache = new Map<string, Promise<FieldFood>>();
  const now = options.now ?? (() => new Date());
  const fresh = async (
    key: string,
    field: GeoPoint & { readonly ident: string },
    language: string,
  ): Promise<FieldFood> => {
    const kept = await options.store?.read(key);
    if (
      kept !== undefined &&
      now().getTime() - Date.parse(kept.fetchedAt) < FoodLimit.cacheDays * MillisecondsPerDay
    )
      return kept;
    const elements = await askOverpass(
      options.fetchJson,
      foodQuery(field),
      options.retryPauseMs ?? RetryPauseMs,
    );
    const found: FieldFood = {
      ident: field.ident,
      eateries: fieldEateries(field, elements, language),
      fetchedAt: now().toISOString(),
    };
    await options.store?.write(key, found);
    return found;
  };
  return (field, language) => {
    const key = `${field.ident}|${language}`;
    let lookup = cache.get(key);
    if (lookup === undefined) {
      if (cache.size >= CacheLimit) cache.clear();
      lookup = fresh(key, field, language);
      cache.set(key, lookup);
      lookup.catch(() => cache.delete(key));
    }
    return lookup;
  };
}
