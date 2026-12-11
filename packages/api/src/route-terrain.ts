/**
 * The ground under a leg (plan, section 22, ideas from AiROGUIDE, item 8)
 * from the Open-Meteo elevation service (Copernicus DEM GLO-90): one
 * request of up to 100 points, kept for good, since the ground does not
 * move, in memory and in a folder.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { routeStrip, stripPoints, type GeoPoint, type RouteStrip } from '@xtour/core';
import type { FetchJson } from './wikimedia-picture';

export const ElevationEndpoint = 'https://api.open-meteo.com/v1/elevation';
const CoordinateDecimals = 5;
const CacheLimit = 200;

export interface TerrainLeg {
  readonly from: GeoPoint & { readonly ident: string };
  readonly to: GeoPoint & { readonly ident: string };
}

export interface TerrainStore {
  read(key: string): Promise<RouteStrip | undefined>;
  write(key: string, strip: RouteStrip): Promise<void>;
}

/** A file name safe key: two idents. */
const StoreKey = /^[A-Za-z0-9-]+_[A-Za-z0-9-]+$/;

/** One JSON file per leg in a folder. */
export function folderTerrainStore(folder: string): TerrainStore {
  const file = (key: string) => path.join(folder, `${key}.json`);
  return {
    read: async (key) => {
      if (!StoreKey.test(key)) return undefined;
      try {
        const strip = JSON.parse(await readFile(file(key), 'utf8')) as Partial<RouteStrip>;
        return Array.isArray(strip.samples) && strip.highest !== undefined
          ? (strip as RouteStrip)
          : undefined;
      } catch {
        return undefined;
      }
    },
    write: async (key, strip) => {
      if (!StoreKey.test(key)) return;
      await mkdir(folder, { recursive: true });
      await writeFile(file(key), JSON.stringify(strip), 'utf8');
    },
  };
}

/** The service's address for the points. */
export function elevationUrl(points: readonly GeoPoint[]): string {
  const list = (pick: (point: GeoPoint) => number) =>
    points.map((point) => pick(point).toFixed(CoordinateDecimals)).join(',');
  return `${ElevationEndpoint}?latitude=${list((p) => p.latitude)}&longitude=${list((p) => p.longitude)}`;
}

function elevations(body: unknown): number[] | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const values = (body as { elevation?: unknown }).elevation;
  return Array.isArray(values) && values.every((value) => typeof value === 'number')
    ? values
    : undefined;
}

export interface RouteTerrainOptions {
  readonly fetchJson: FetchJson;
  /** Kept between runs; absent: kept in memory only. */
  readonly store?: TerrainStore;
}

/** The strip of a leg; null for one too long for a strip. Fails when the service does. */
export function routeTerrainLookup(
  options: RouteTerrainOptions,
): (leg: TerrainLeg) => Promise<RouteStrip | null> {
  const cache = new Map<string, Promise<RouteStrip | null>>();
  const fresh = async (key: string, leg: TerrainLeg): Promise<RouteStrip | null> => {
    const points = stripPoints(leg.from, leg.to);
    if (points.length === 0) return null;
    const kept = await options.store?.read(key);
    if (kept !== undefined) return kept;
    const heights = elevations(await options.fetchJson(elevationUrl(points)));
    const strip = heights === undefined ? undefined : routeStrip(points, heights);
    if (strip === undefined) throw new Error('The elevation service answered without heights');
    await options.store?.write(key, strip);
    return strip;
  };
  return (leg) => {
    const key = `${leg.from.ident}_${leg.to.ident}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    if (cache.size >= CacheLimit) cache.clear();
    const lookup = fresh(key, leg);
    cache.set(key, lookup);
    lookup.catch(() => cache.delete(key));
    return lookup;
  };
}
