/**
 * The community catalog as the page sees it (plan, section 13): the
 * tours of each followed catalog, with what the library already has.
 * The index format itself is checked in @xtour/api (catalog.ts).
 */

/** A tour in a catalog's `index.json`. */
export interface CatalogEntry {
  readonly id: string;
  readonly version: string;
  readonly name: string;
  readonly titles: Readonly<Record<string, string>>;
  readonly description: string;
  readonly authors: readonly string[];
  readonly license: string;
  readonly languages: readonly string[];
  readonly countries: readonly string[];
  readonly aircraftClass: string;
  readonly type: string;
  readonly route: readonly string[];
  readonly legs: number;
  readonly totalNm: number;
  readonly flightMinutes: number;
  readonly days: number;
  readonly tags: readonly string[];
  readonly updatedAt: string;
  readonly package: { readonly path: string; readonly sha256: string; readonly bytes: number };
}

/** A tour of a catalog, as the library has it. */
export interface CatalogTour extends CatalogEntry {
  /** The version in the library; null when it is not there. */
  readonly installedVersion: string | null;
  /** The catalog has a newer version than the library. */
  readonly update: boolean;
}

export interface CatalogView {
  readonly url: string;
  /** The catalog's own name; null until its index was read once. */
  readonly name: string | null;
  readonly fetchedAt: string | null;
  /** Why the index could not be read now; the list is the last one kept, if any. */
  readonly error: string | null;
  readonly tours: readonly CatalogTour[];
}

/** The catalogs the user follows (`ApiPath.settingsCatalogs`). */
export interface CatalogSettings {
  readonly urls: readonly string[];
}

/**
 * The shared catalog (github.com/501NotImplemented/xplane-tours), followed
 * by default; the user may stop following it.
 */
export const SharedCatalogUrl =
  'https://raw.githubusercontent.com/501NotImplemented/xplane-tours/main/index.json';

/** Where things are in a catalog repository. */
export const CatalogPaths = {
  /** The index, at the catalog's root. */
  indexFile: 'index.json',
  /** The packages, under this folder. */
  toursFolder: 'tours',
} as const;

export const CatalogSettingsLimit = {
  /** Catalogs followed at most. */
  maxCatalogs: 20,
  maxUrlLength: 500,
} as const;
