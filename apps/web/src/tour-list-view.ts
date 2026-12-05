/**
 * The tour library list: filters (country, tour type, aircraft class,
 * status) and the order, with group headings when ordered by country,
 * type or aircraft. Pure, so it is tested without a page.
 */
import type { TourStatus, TourSummary, TourType, AircraftClassId } from '@xtour/core';

/** '' means any. */
export interface TourListFilter {
  readonly country: string;
  readonly type: TourType | '';
  readonly aircraftClass: AircraftClassId | '';
  readonly status: TourStatus | '';
}

export const NoTourFilter: TourListFilter = {
  country: '',
  type: '',
  aircraftClass: '',
  status: '',
};

export const TourSort = {
  country: 'country',
  type: 'type',
  aircraft: 'aircraft',
  recent: 'recent',
  name: 'name',
  distance: 'distance',
} as const;
export type TourSort = (typeof TourSort)[keyof typeof TourSort];

export const DefaultTourSort: TourSort = TourSort.country;

/** The values the tours have, so a filter offers only what can match. */
export interface TourFacets {
  readonly countries: readonly string[];
  readonly types: readonly TourType[];
  readonly aircraftClasses: readonly AircraftClassId[];
  readonly statuses: readonly TourStatus[];
}

const distinct = <T>(values: readonly T[]): T[] => [...new Set(values)];

export function tourFacets(
  tours: readonly TourSummary[],
  countryName: (code: string) => string,
  locale: string,
): TourFacets {
  return {
    countries: distinct(tours.flatMap((tour) => tour.countries)).sort((a, b) =>
      countryName(a).localeCompare(countryName(b), locale),
    ),
    types: distinct(tours.map((tour) => tour.type)),
    aircraftClasses: distinct(tours.map((tour) => tour.aircraftClass)),
    statuses: distinct(tours.map((tour) => tour.status)),
  };
}

export function filterTours(tours: readonly TourSummary[], filter: TourListFilter): TourSummary[] {
  return tours.filter(
    (tour) =>
      (filter.country === '' || tour.countries.includes(filter.country)) &&
      (filter.type === '' || tour.type === filter.type) &&
      (filter.aircraftClass === '' || tour.aircraftClass === filter.aircraftClass) &&
      (filter.status === '' || tour.status === filter.status),
  );
}

export interface TourGroup {
  /** The heading over the group; null: one list without headings. */
  readonly heading: string | null;
  readonly tours: readonly TourSummary[];
}

export interface GroupLabels {
  readonly country: (code: string) => string;
  readonly noCountry: string;
  readonly type: (type: TourType) => string;
  readonly aircraft: (classId: AircraftClassId) => string;
}

/** A tour's group by country: where it starts. */
const homeCountry = (tour: TourSummary): string | undefined => tour.countries[0];

/**
 * The tours in order. By country, type or aircraft they come in groups,
 * headings sorted by name, and by name within a group; the other orders
 * give one list.
 */
export function sortTours(
  tours: readonly TourSummary[],
  sort: TourSort,
  labels: GroupLabels,
  locale: string,
): TourGroup[] {
  const byName = (a: TourSummary, b: TourSummary) => a.name.localeCompare(b.name, locale);
  const list = (compare: (a: TourSummary, b: TourSummary) => number): TourGroup[] =>
    tours.length === 0 ? [] : [{ heading: null, tours: [...tours].sort(compare) }];
  const grouped = (heading: (tour: TourSummary) => string): TourGroup[] => {
    const groups = new Map<string, TourSummary[]>();
    for (const tour of tours) {
      const key = heading(tour);
      groups.set(key, [...(groups.get(key) ?? []), tour]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b, locale))
      .map(([key, members]) => ({ heading: key, tours: members.sort(byName) }));
  };
  switch (sort) {
    case TourSort.country:
      return grouped((tour) => {
        const home = homeCountry(tour);
        return home === undefined ? labels.noCountry : labels.country(home);
      });
    case TourSort.type:
      return grouped((tour) => labels.type(tour.type));
    case TourSort.aircraft:
      return grouped((tour) => labels.aircraft(tour.aircraftClass));
    case TourSort.recent:
      return list((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    case TourSort.name:
      return list(byName);
    case TourSort.distance:
      return list((a, b) => a.totalNm - b.totalNm);
  }
}

/** Country names in the UI language ("UA" → "Україна"); the code when unknown. */
export function countryNamer(locale: string): (code: string) => string {
  let names: Intl.DisplayNames | undefined;
  try {
    names = new Intl.DisplayNames([locale], { type: 'region' });
  } catch {
    names = undefined;
  }
  return (code) => {
    try {
      return names?.of(code) ?? code;
    } catch {
      return code;
    }
  };
}
