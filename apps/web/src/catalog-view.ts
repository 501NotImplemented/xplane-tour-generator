/**
 * The catalog panel's choices: which tours a filter keeps, the facets to
 * filter by, and what each tour's button does (Phase 4).
 */
import type { CatalogTour, CatalogView } from '@xtour/core';

export interface CatalogFilter {
  readonly text: string;
  readonly country: string;
  readonly aircraftClass: string;
  readonly language: string;
  /** Longest tour wanted, NM; 0: any. */
  readonly maxNm: number;
}

export const NoCatalogFilter: CatalogFilter = {
  text: '',
  country: '',
  aircraftClass: '',
  language: '',
  maxNm: 0,
};

/** A tour with the catalog it comes from. */
export interface ListedTour {
  readonly url: string;
  readonly tour: CatalogTour;
}

const fold = (text: string, locale: string) => text.toLocaleLowerCase(locale);

/** Every catalog's tours that fit the filter; one id in two catalogs shows twice. */
export function filterCatalog(
  views: readonly CatalogView[],
  filter: CatalogFilter,
  locale: string,
): ListedTour[] {
  const words = fold(filter.text, locale).split(/\s+/).filter(Boolean);
  return views.flatMap((view) =>
    view.tours
      .filter((tour) => {
        if (filter.country !== '' && !tour.countries.includes(filter.country)) return false;
        if (filter.aircraftClass !== '' && tour.aircraftClass !== filter.aircraftClass)
          return false;
        if (filter.language !== '' && !tour.languages.includes(filter.language)) return false;
        if (filter.maxNm > 0 && tour.totalNm > filter.maxNm) return false;
        const haystack = fold(
          [
            tour.name,
            ...Object.values(tour.titles),
            tour.description,
            ...tour.route,
            ...tour.tags,
            ...tour.authors,
          ].join(' '),
          locale,
        );
        return words.every((word) => haystack.includes(word));
      })
      .map((tour) => ({ url: view.url, tour })),
  );
}

/** The values each filter can take, from the tours shown. */
export function catalogFacets(views: readonly CatalogView[]): {
  countries: string[];
  aircraftClasses: string[];
  languages: string[];
} {
  const tours = views.flatMap((view) => view.tours);
  const unique = (values: readonly string[]) => [...new Set(values)].sort();
  return {
    countries: unique(tours.flatMap((tour) => tour.countries)),
    aircraftClasses: unique(tours.map((tour) => tour.aircraftClass)),
    languages: unique(tours.flatMap((tour) => tour.languages)),
  };
}

export const CatalogAction = {
  download: 'download',
  update: 'update',
  /** In the library at this version or newer. */
  inLibrary: 'in-library',
} as const;
export type CatalogAction = (typeof CatalogAction)[keyof typeof CatalogAction];

export function catalogAction(tour: CatalogTour): CatalogAction {
  if (tour.installedVersion === null) return CatalogAction.download;
  return tour.update ? CatalogAction.update : CatalogAction.inLibrary;
}

/** The address a user typed, made whole: "example.org/index.json" → "https://…". */
export function catalogUrlFrom(text: string): string {
  const trimmed = text.trim();
  return /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
