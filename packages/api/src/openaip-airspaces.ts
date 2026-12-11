/**
 * Airspaces from openAIP (www.openaip.net, CC BY-NC 4.0), with the user's
 * own API key. Like the reporting points (openaip-reporting-points.ts),
 * a country is fetched whole, kept on disk for a month and searched here:
 * the API has no search along a line.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AirspaceClassLetters,
  AirspaceIgnoredTypes,
  AirspaceKind,
  AirspaceLimit,
  AirspaceSource,
  AirspaceTypes,
  OpenAipAltitudeDatum,
  OpenAipAltitudeUnit,
  ReportingPointLimit,
  legAirspaces,
  type AirspaceCandidate,
  type AltitudeLimit,
  type Corner,
  type LegAirspaces,
} from '@xtour/core';
import type { FetchWithKey, ReportingLegEnd } from './openaip-reporting-points';

const Api = 'https://api.core.openaip.net/api/airspaces';
const CountryCode = /^[A-Z]{2}$/;
const MillisecondsPerDay = 86_400_000;

/** A country's airspaces as kept on disk. */
export interface CountryAirspaces {
  readonly country: string;
  readonly fetchedAt: string;
  readonly airspaces: readonly AirspaceCandidate[];
}

export interface AirspaceStore {
  read(country: string): Promise<CountryAirspaces | undefined>;
  write(airspaces: CountryAirspaces): Promise<void>;
}

/** One JSON file per country in a folder. */
export function folderAirspaceStore(folder: string): AirspaceStore {
  const file = (country: string) => path.join(folder, `${country}.json`);
  return {
    read: async (country) => {
      try {
        return JSON.parse(await readFile(file(country), 'utf8')) as CountryAirspaces;
      } catch {
        return undefined;
      }
    },
    write: async (airspaces) => {
      await mkdir(folder, { recursive: true });
      await writeFile(file(airspaces.country), JSON.stringify(airspaces), 'utf8');
    },
  };
}

function altitudeLimit(value: unknown): AltitudeLimit | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const limit = value as Record<string, unknown>;
  if (typeof limit.value !== 'number' || typeof limit.unit !== 'number') return undefined;
  if (typeof limit.referenceDatum !== 'number') return undefined;
  const unit = OpenAipAltitudeUnit[limit.unit];
  const datum = OpenAipAltitudeDatum[limit.referenceDatum];
  if (unit === undefined || datum === undefined) return undefined;
  return { value: limit.value, unit, datum };
}

const Decimal = 10;
const Scale = Decimal ** AirspaceLimit.coordinateDecimals;
const rounded = (value: number) => Math.round(value * Scale) / Scale;

function outerRing(geometry: unknown): Corner[] | undefined {
  const shape = geometry as { type?: unknown; coordinates?: unknown } | undefined;
  if (shape?.type !== 'Polygon' || !Array.isArray(shape.coordinates)) return undefined;
  const ring: unknown = shape.coordinates[0];
  if (!Array.isArray(ring)) return undefined;
  const corners: Corner[] = [];
  for (const corner of ring) {
    if (!Array.isArray(corner)) return undefined;
    const [longitude, latitude] = corner as unknown[];
    if (typeof longitude !== 'number' || typeof latitude !== 'number') return undefined;
    corners.push([rounded(longitude), rounded(latitude)]);
  }
  return corners;
}

/** The airspaces of one page of an openAIP answer; malformed and ignored ones are dropped. */
export function airspacesFromPage(answer: unknown): {
  airspaces: AirspaceCandidate[];
  totalPages: number;
} {
  const page =
    typeof answer === 'object' && answer !== null ? (answer as Record<string, unknown>) : {};
  const items = Array.isArray(page.items) ? page.items : [];
  const airspaces: AirspaceCandidate[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const entry = item as Record<string, unknown>;
    if (typeof entry.name !== 'string' || typeof entry.type !== 'number') continue;
    if (AirspaceIgnoredTypes.has(entry.type)) continue;
    const lower = altitudeLimit(entry.lowerLimit);
    const upper = altitudeLimit(entry.upperLimit);
    const polygon = outerRing(entry.geometry);
    if (lower === undefined || upper === undefined || polygon === undefined) continue;
    const icaoClass =
      typeof entry.icaoClass === 'number' ? (AirspaceClassLetters[entry.icaoClass] ?? null) : null;
    airspaces.push({
      name: entry.name.trim(),
      kind: AirspaceTypes[entry.type] ?? AirspaceKind.other,
      icaoClass,
      lower,
      upper,
      polygon,
    });
  }
  const totalPages = typeof page.totalPages === 'number' ? page.totalPages : 1;
  return { airspaces, totalPages };
}

async function fetchCountry(
  country: string,
  apiKey: string,
  fetchWithKey: FetchWithKey,
): Promise<AirspaceCandidate[]> {
  const airspaces: AirspaceCandidate[] = [];
  for (let page = 1; page <= ReportingPointLimit.maxPages; page += 1) {
    const query = new URLSearchParams({
      country,
      page: String(page),
      limit: String(ReportingPointLimit.pageSize),
    });
    const answer = await fetchWithKey(`${Api}?${query}`, apiKey);
    const read = airspacesFromPage(answer);
    airspaces.push(...read.airspaces);
    const items = (answer as { items?: unknown } | null)?.items;
    if (page >= read.totalPages || !Array.isArray(items) || items.length === 0) break;
  }
  return airspaces;
}

export interface AirspacesOptions {
  /** The user's openAIP key, or null without one. */
  readonly apiKey: () => string | null;
  readonly fetchWithKey: FetchWithKey;
  readonly store: AirspaceStore;
  readonly now: () => Date;
  /** The countries flown over between the airports (countriesOnTheWay); absent: none. */
  readonly countriesOnTheWay?: (from: ReportingLegEnd, to: ReportingLegEnd) => Promise<string[]>;
}

/**
 * The airspaces a leg passes through. A country is fetched once a month,
 * and once at a time. The countries of the leg's airports are searched,
 * and those it flies over between them when `countriesOnTheWay` is given.
 */
export function airspacesLookup(
  options: AirspacesOptions,
): (from: ReportingLegEnd, to: ReportingLegEnd) => Promise<LegAirspaces> {
  const pending = new Map<string, Promise<readonly AirspaceCandidate[]>>();

  const countryAirspaces = (country: string, apiKey: string) => {
    const running = pending.get(country);
    if (running !== undefined) return running;
    const work = (async () => {
      const kept = await options.store.read(country);
      const age =
        kept === undefined ? Infinity : options.now().getTime() - Date.parse(kept.fetchedAt);
      if (kept !== undefined && age < AirspaceLimit.cacheDays * MillisecondsPerDay)
        return kept.airspaces;
      const airspaces = await fetchCountry(country, apiKey, options.fetchWithKey);
      if (airspaces.length > 0)
        await options.store.write({
          country,
          fetchedAt: options.now().toISOString(),
          airspaces,
        });
      return airspaces;
    })();
    pending.set(country, work);
    void work.finally(() => pending.delete(country)).catch(() => undefined);
    return work;
  };

  return async (from, to) => {
    const apiKey = options.apiKey();
    if (apiKey === null) return { source: AirspaceSource.noKey, airspaces: [] };
    const between = (await options.countriesOnTheWay?.(from, to)) ?? [];
    const countries = [...new Set([from.country, ...between, to.country])].filter(
      (country): country is string => country !== null && CountryCode.test(country),
    );
    const candidates: AirspaceCandidate[] = [];
    for (const country of countries) candidates.push(...(await countryAirspaces(country, apiKey)));
    return { source: AirspaceSource.openAip, airspaces: legAirspaces(from, to, candidates) };
  };
}
