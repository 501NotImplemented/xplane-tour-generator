/**
 * VFR reporting points from openAIP (www.openaip.net, CC BY-NC 4.0), with
 * the user's own API key. The API lists a country's points; it has no
 * search by position, so each country is fetched whole, kept on disk for
 * a month (openAIP asks clients to cache) and searched here.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ReportingPointLimit,
  ReportingPointSource,
  legReportingPoints,
  type LegEnd,
  type LegReportingPoints,
  type ReportingPointCandidate,
} from '@xtour/core';

const Api = 'https://api.core.openaip.net/api/reporting-points';
const KeyHeader = 'x-openaip-api-key';
const CountryCode = /^[A-Z]{2}$/;
const RequestTimeoutMs = 30_000;
const MillisecondsPerDay = 86_400_000;
const Longitude = 0;
const Latitude = 1;

/** Fetches a URL with the API key, as JSON. */
export type FetchWithKey = (url: string, apiKey: string) => Promise<unknown>;

/** `FetchWithKey` over the network; a refused key says so. */
export function httpFetchWithKey(userAgent: string): FetchWithKey {
  return async (url, apiKey) => {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json', [KeyHeader]: apiKey },
      signal: AbortSignal.timeout(RequestTimeoutMs),
    });
    if (!response.ok) throw new Error(`${response.status} from openAIP`);
    return response.json();
  };
}

/** A country's points as kept on disk. */
export interface CountryPoints {
  readonly country: string;
  readonly fetchedAt: string;
  readonly points: readonly ReportingPointCandidate[];
}

export interface ReportingPointStore {
  read(country: string): Promise<CountryPoints | undefined>;
  write(points: CountryPoints): Promise<void>;
}

/** One JSON file per country in a folder. */
export function folderReportingPointStore(folder: string): ReportingPointStore {
  const file = (country: string) => path.join(folder, `${country}.json`);
  return {
    read: async (country) => {
      try {
        return JSON.parse(await readFile(file(country), 'utf8')) as CountryPoints;
      } catch {
        return undefined;
      }
    },
    write: async (points) => {
      await mkdir(folder, { recursive: true });
      await writeFile(file(points.country), JSON.stringify(points), 'utf8');
    },
  };
}

/** The points of one page of an openAIP answer; malformed entries are dropped. */
export function pointsFromPage(answer: unknown): {
  points: ReportingPointCandidate[];
  totalPages: number;
} {
  const page =
    typeof answer === 'object' && answer !== null ? (answer as Record<string, unknown>) : {};
  const items = Array.isArray(page.items) ? page.items : [];
  const points: ReportingPointCandidate[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const entry = item as Record<string, unknown>;
    const coordinates = (entry.geometry as { coordinates?: unknown } | undefined)?.coordinates;
    if (typeof entry.name !== 'string' || !Array.isArray(coordinates)) continue;
    const longitude = coordinates[Longitude];
    const latitude = coordinates[Latitude];
    if (typeof longitude !== 'number' || typeof latitude !== 'number') continue;
    points.push({
      name: entry.name.trim(),
      latitude,
      longitude,
      compulsory: entry.compulsory === true,
    });
  }
  const totalPages = typeof page.totalPages === 'number' ? page.totalPages : 1;
  return { points, totalPages };
}

async function fetchCountry(
  country: string,
  apiKey: string,
  fetchWithKey: FetchWithKey,
): Promise<ReportingPointCandidate[]> {
  const points: ReportingPointCandidate[] = [];
  for (let page = 1; page <= ReportingPointLimit.maxPages; page += 1) {
    const query = new URLSearchParams({
      country,
      page: String(page),
      limit: String(ReportingPointLimit.pageSize),
    });
    const answer = pointsFromPage(await fetchWithKey(`${Api}?${query}`, apiKey));
    points.push(...answer.points);
    if (page >= answer.totalPages || answer.points.length === 0) break;
  }
  return points;
}

export interface ReportingPointsOptions {
  /** The user's openAIP key, or null without one. */
  readonly apiKey: () => string | null;
  readonly fetchWithKey: FetchWithKey;
  readonly store: ReportingPointStore;
  readonly now: () => Date;
}

/** An end of the leg with its country. */
export interface ReportingLegEnd extends LegEnd {
  readonly country: string | null;
}

/**
 * The reporting points of a leg. A country is fetched once a month, and
 * once at a time: a booklet asks for every leg at once.
 */
export function reportingPointsLookup(
  options: ReportingPointsOptions,
): (from: ReportingLegEnd, to: ReportingLegEnd) => Promise<LegReportingPoints> {
  const pending = new Map<string, Promise<readonly ReportingPointCandidate[]>>();

  const countryPoints = (country: string, apiKey: string) => {
    const running = pending.get(country);
    if (running !== undefined) return running;
    const work = (async () => {
      const kept = await options.store.read(country);
      const age =
        kept === undefined ? Infinity : options.now().getTime() - Date.parse(kept.fetchedAt);
      if (kept !== undefined && age < ReportingPointLimit.cacheDays * MillisecondsPerDay)
        return kept.points;
      const points = await fetchCountry(country, apiKey, options.fetchWithKey);
      // An empty answer is not kept: it may be a country without points, or an answer misread.
      if (points.length > 0)
        await options.store.write({ country, fetchedAt: options.now().toISOString(), points });
      return points;
    })();
    pending.set(country, work);
    void work.finally(() => pending.delete(country)).catch(() => undefined);
    return work;
  };

  return async (from, to) => {
    const apiKey = options.apiKey();
    if (apiKey === null) return { source: ReportingPointSource.noKey, points: [] };
    const countries = [...new Set([from.country, to.country])].filter(
      (country): country is string => country !== null && CountryCode.test(country),
    );
    const candidates: ReportingPointCandidate[] = [];
    for (const country of countries) candidates.push(...(await countryPoints(country, apiKey)));
    return {
      source: ReportingPointSource.openAip,
      points: legReportingPoints(from, to, candidates),
    };
  };
}
