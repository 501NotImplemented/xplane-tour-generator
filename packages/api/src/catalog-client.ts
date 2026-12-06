/**
 * The catalogs the user follows (plan, section 13): their indexes, kept
 * on disk so the list still shows offline, and the download of a tour,
 * checked against the index before it reaches the library. A newer
 * version replaces the tour in the library and keeps the progress of the
 * legs that did not change (TourApi.importPackage).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CatalogTour, CatalogView, Tour } from '@xtour/core';
import { CatalogIndex, packageUrl, sha256Hex } from './catalog';
import { CatalogLimit } from './catalog.constants';

export { CatalogLimit };
import { compareVersions } from './tour-api';
import { PackageLimit } from './tour-package.constants';
import { coverPackageName, readPackage } from './tour-package';
import { coverMediaType } from './tour-cover';

/** A catalog tour as its package has it, not imported. */
export interface CatalogPreview {
  readonly tour: Tour;
  /** The author's cover image as a `data:` address, with its credit. */
  readonly cover: { readonly url: string; readonly credit: string } | null;
}

/** Hosts a catalog may be read from over plain HTTP: the user's own machine, for testing. */
const LocalHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whether an address can be a catalog index: HTTPS, or HTTP on this computer. */
export function isCatalogUrl(text: string): boolean {
  try {
    const url = new URL(text);
    if (url.username !== '' || url.password !== '') return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && LocalHosts.has(url.hostname));
  } catch {
    return false;
  }
}

/** Fetches a URL's bytes, at most `maxBytes`. */
export type FetchBytes = (url: string, maxBytes: number) => Promise<Uint8Array>;

export function httpFetchBytes(userAgent: string): FetchBytes {
  return async (url, maxBytes) => {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(CatalogLimit.requestTimeoutMs),
      redirect: 'follow',
    });
    if (!response.ok) throw new Error(`${response.status} from ${new URL(url).hostname}`);
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > maxBytes) throw new Error('The file is larger than allowed.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new Error('The file is larger than allowed.');
    return bytes;
  };
}

export interface CachedIndex {
  readonly url: string;
  readonly fetchedAt: string;
  readonly index: CatalogIndex;
}

export interface CatalogCache {
  read(url: string): Promise<CachedIndex | undefined>;
  write(cached: CachedIndex): Promise<void>;
}

/** One file per catalog, named by the hash of its address. */
export function folderCatalogCache(folder: string): CatalogCache {
  const file = (url: string) =>
    path.join(
      folder,
      `${sha256Hex(new TextEncoder().encode(url)).slice(0, CatalogLimit.cacheNameLength)}.json`,
    );
  return {
    read: async (url) => {
      try {
        const cached = JSON.parse(await readFile(file(url), 'utf8')) as CachedIndex;
        return cached.url === url ? cached : undefined;
      } catch {
        return undefined;
      }
    },
    write: async (cached) => {
      await mkdir(folder, { recursive: true });
      await writeFile(file(cached.url), JSON.stringify(cached), 'utf8');
    },
  };
}

export const CatalogErrorCode = {
  notFollowed: 'not-followed',
  noSuchTour: 'no-such-tour',
  checksum: 'checksum',
  installed: 'installed',
} as const;
export type CatalogErrorCode = (typeof CatalogErrorCode)[keyof typeof CatalogErrorCode];

export class CatalogError extends Error {
  constructor(
    readonly code: CatalogErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CatalogError';
  }
}

export interface CatalogServiceOptions {
  /** The catalog addresses the user follows. */
  readonly urls: () => readonly string[];
  readonly fetchBytes: FetchBytes;
  readonly cache: CatalogCache;
  /** The version of a tour in the library, or undefined. */
  readonly installedVersion: (id: string) => Promise<string | undefined>;
  /** Puts a checked package into the library. */
  readonly importPackage: (bytes: Uint8Array) => Promise<unknown>;
  readonly now: () => Date;
}

export class CatalogService {
  constructor(private readonly options: CatalogServiceOptions) {}

  /** Every followed catalog with its tours; `refresh` asks for each index again. */
  async browse(refresh = false): Promise<CatalogView[]> {
    return Promise.all(this.options.urls().map((url) => this.view(url, refresh)));
  }

  /**
   * Downloads a tour, checks it against the index, and puts it into the
   * library; a newer version replaces the one there.
   */
  async install(url: string, id: string): Promise<{ id: string; version: string }> {
    const { entry } = await this.entry(url, id);
    const installed = await this.options.installedVersion(id);
    if (installed !== undefined && compareVersions(entry.version, installed) <= 0) {
      throw new CatalogError(CatalogErrorCode.installed, 'This version is already in the library.');
    }
    await this.options.importPackage(await this.download(url, entry));
    return { id, version: entry.version };
  }

  /**
   * A tour of a catalog as its package has it, checked the same way as for
   * a download but kept out of the library: the briefing, the rules, the
   * route and the cover image (as a data address, its type told from its
   * bytes).
   */
  async preview(url: string, id: string): Promise<CatalogPreview> {
    const { entry } = await this.entry(url, id);
    const read = readPackage(await this.download(url, entry));
    const tour = read.tour;
    const coverBytes = tour.cover ? read.media[coverPackageName(tour.cover.mediaType)] : undefined;
    const coverType = coverBytes === undefined ? undefined : coverMediaType(coverBytes);
    return {
      tour,
      cover:
        coverBytes !== undefined && coverType !== undefined && coverType === tour.cover?.mediaType
          ? {
              url: `data:${coverType};base64,${Buffer.from(coverBytes).toString('base64')}`,
              credit: tour.cover.credit,
            }
          : null,
    };
  }

  private async entry(url: string, id: string): Promise<{ entry: CatalogIndex['tours'][number] }> {
    if (!this.options.urls().includes(url)) {
      throw new CatalogError(CatalogErrorCode.notFollowed, 'This catalog is not in the settings.');
    }
    const cached = await this.index(url, false);
    const entry = cached.index.tours.find((tour) => tour.id === id);
    if (entry === undefined) {
      throw new CatalogError(CatalogErrorCode.noSuchTour, `No tour ${id} in the catalog.`);
    }
    return { entry };
  }

  private async download(url: string, entry: CatalogIndex['tours'][number]): Promise<Uint8Array> {
    const bytes = await this.options.fetchBytes(
      packageUrl(url, entry),
      PackageLimit.maxPackageBytes,
    );
    if (bytes.byteLength !== entry.package.bytes || sha256Hex(bytes) !== entry.package.sha256) {
      throw new CatalogError(
        CatalogErrorCode.checksum,
        'The downloaded package does not match the catalog index.',
      );
    }
    return bytes;
  }

  private async view(url: string, refresh: boolean): Promise<CatalogView> {
    let cached: CachedIndex | undefined;
    let error: string | null = null;
    try {
      cached = await this.index(url, refresh);
    } catch (problem) {
      error = problem instanceof Error ? problem.message : String(problem);
      cached = await this.options.cache.read(url);
    }
    const tours = await Promise.all(
      (cached?.index.tours ?? []).map(async (entry): Promise<CatalogTour> => {
        const installed = (await this.options.installedVersion(entry.id)) ?? null;
        return {
          ...entry,
          installedVersion: installed,
          update: installed !== null && compareVersions(entry.version, installed) > 0,
        };
      }),
    );
    return {
      url,
      name: cached?.index.name ?? null,
      fetchedAt: cached?.fetchedAt ?? null,
      error,
      tours,
    };
  }

  /** The index, from the cache while it is fresh; read anew otherwise. */
  private async index(url: string, refresh: boolean): Promise<CachedIndex> {
    const kept = await this.options.cache.read(url);
    const now = this.options.now();
    if (
      !refresh &&
      kept !== undefined &&
      now.getTime() - Date.parse(kept.fetchedAt) < CatalogLimit.refreshMs
    ) {
      return kept;
    }
    const bytes = await this.options.fetchBytes(url, CatalogLimit.maxIndexBytes);
    const parsed = CatalogIndex.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    if (!parsed.success) throw new Error('The address does not give a tour catalog index.');
    const cached: CachedIndex = { url, fetchedAt: now.toISOString(), index: parsed.data };
    await this.options.cache.write(cached);
    return cached;
  }
}
