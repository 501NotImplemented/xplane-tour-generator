/**
 * The tour library list: filters (whose tours, continent, countries,
 * tour type, aircraft class, status, length), the count each choice
 * would give, and the order, with group headings when ordered by country,
 * type or aircraft. Pure, so it is tested without a page.
 */
import type { TourStatus, TourSummary, TourType, AircraftClassId } from '@xtour/core';
import { Continent, continentOf } from './country-continents';

/** Whose tours: the pilot's own, imported from a community site, or both. */
export const TourSource = { all: '', mine: 'mine', community: 'community' } as const;
export type TourSource = (typeof TourSource)[keyof typeof TourSource];

/** A range of a figure, from `min` up to below `below`; below null: no upper end. */
export interface TourBand {
  readonly id: string;
  readonly min: number;
  readonly below: number | null;
}

const band = (min: number, below: number | null): TourBand => ({
  id: below === null ? `${min}+` : `${min}-${below}`,
  min,
  below,
});

/** Where each band starts, in order; the last one has no end. */
const BandStarts = {
  legs: { few: 1, some: 6, many: 11, most: 21 },
  days: { oneDay: 0, weekend: 2, week: 4, longer: 8 },
  distance: { local: 0, regional: 300, national: 1000, continental: 3000 },
} as const;

const bandsFrom = (starts: Readonly<Record<string, number>>): TourBand[] => {
  const edges = Object.values(starts);
  return edges.map((min, index) => band(min, edges[index + 1] ?? null));
};

/** The ranges the list offers, in the order shown. */
export const TourBands = {
  legs: bandsFrom(BandStarts.legs),
  days: bandsFrom(BandStarts.days),
  distance: bandsFrom(BandStarts.distance),
} as const;
export type TourBandKey = keyof typeof TourBands;

/** '' (and an empty list) means any. */
export interface TourListFilter {
  readonly source: TourSource;
  readonly continent: Continent | '';
  /** Any of these: a tour matches when its route touches one of them. */
  readonly countries: readonly string[];
  readonly type: TourType | '';
  readonly aircraftClass: AircraftClassId | '';
  readonly status: TourStatus | '';
  readonly legs: string;
  readonly days: string;
  readonly distance: string;
}

export const NoTourFilter: TourListFilter = {
  source: TourSource.all,
  continent: '',
  countries: [],
  type: '',
  aircraftClass: '',
  status: '',
  legs: '',
  days: '',
  distance: '',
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

/** The figure of a tour a band filter looks at. */
const BandFigure: Readonly<Record<TourBandKey, (tour: TourSummary) => number>> = {
  legs: (tour) => tour.legs,
  days: (tour) => tour.days,
  distance: (tour) => tour.totalNm,
};

const inBand = (value: number, range: TourBand): boolean =>
  value >= range.min && (range.below === null || value < range.below);

/** The band of a figure by its id; undefined for '' or an id no longer offered. */
export function tourBand(key: TourBandKey, id: string): TourBand | undefined {
  return TourBands[key].find((entry) => entry.id === id);
}

export function sourceOf(tour: TourSummary): Exclude<TourSource, ''> {
  return tour.origin === undefined ? TourSource.mine : TourSource.community;
}

type FilterKey = keyof TourListFilter;

/** One condition of the filter; true when it is not set. */
function matches(tour: TourSummary, filter: TourListFilter, key: FilterKey): boolean {
  switch (key) {
    case 'source':
      return filter.source === TourSource.all || sourceOf(tour) === filter.source;
    case 'continent':
      return (
        filter.continent === '' ||
        tour.countries.some((country) => continentOf(country) === filter.continent)
      );
    case 'countries':
      return (
        filter.countries.length === 0 ||
        tour.countries.some((country) => filter.countries.includes(country))
      );
    case 'type':
      return filter.type === '' || tour.type === filter.type;
    case 'aircraftClass':
      return filter.aircraftClass === '' || tour.aircraftClass === filter.aircraftClass;
    case 'status':
      return filter.status === '' || tour.status === filter.status;
    case 'legs':
    case 'days':
    case 'distance': {
      const range = tourBand(key, filter[key]);
      return range === undefined || inBand(BandFigure[key](tour), range);
    }
  }
}

const FilterKeys = Object.keys(NoTourFilter) as FilterKey[];

/** The tours every condition keeps; `except` is left out (for its own counts). */
export function filterTours(
  tours: readonly TourSummary[],
  filter: TourListFilter,
  except?: FilterKey,
): TourSummary[] {
  return tours.filter((tour) =>
    FilterKeys.every((key) => key === except || matches(tour, filter, key)),
  );
}

/** How many tours each value would show, the other conditions kept. */
export interface TourFacetCounts {
  readonly sources: ReadonlyMap<TourSource, number>;
  readonly continents: ReadonlyMap<Continent, number>;
  readonly countries: ReadonlyMap<string, number>;
  readonly types: ReadonlyMap<TourType, number>;
  readonly aircraftClasses: ReadonlyMap<AircraftClassId, number>;
  readonly statuses: ReadonlyMap<TourStatus, number>;
  readonly legs: ReadonlyMap<string, number>;
  readonly days: ReadonlyMap<string, number>;
  readonly distance: ReadonlyMap<string, number>;
}

function count<T>(tours: readonly TourSummary[], values: (tour: TourSummary) => readonly T[]) {
  const counts = new Map<T, number>();
  for (const tour of tours) {
    for (const value of new Set(values(tour))) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/**
 * Faceted counts: each filter's values counted over the tours the other
 * filters keep, so a choice shows what it would give before it is made.
 */
export function tourFacetCounts(
  tours: readonly TourSummary[],
  filter: TourListFilter,
): TourFacetCounts {
  const without = (key: FilterKey) => filterTours(tours, filter, key);
  const bands = (key: TourBandKey) =>
    count(without(key), (tour) =>
      TourBands[key]
        .filter((range) => inBand(BandFigure[key](tour), range))
        .map((range) => range.id),
    );
  const sourceTours = without('source');
  return {
    sources: new Map<TourSource, number>([
      [TourSource.all, sourceTours.length],
      ...count(sourceTours, (tour) => [sourceOf(tour)]),
    ]),
    continents: count(without('continent'), (tour) =>
      tour.countries.flatMap((country) => continentOf(country) ?? []),
    ),
    countries: count(without('countries'), (tour) => tour.countries),
    types: count(without('type'), (tour) => [tour.type]),
    aircraftClasses: count(without('aircraftClass'), (tour) => [tour.aircraftClass]),
    statuses: count(without('status'), (tour) => [tour.status]),
    legs: bands('legs'),
    days: bands('days'),
    distance: bands('distance'),
  };
}

/** The values the tours have, so a filter offers only what can match. */
export interface TourFacets {
  readonly continents: readonly Continent[];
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
  const continents = new Set(
    tours.flatMap((tour) => tour.countries.flatMap((country) => continentOf(country) ?? [])),
  );
  return {
    continents: Object.values(Continent).filter((continent) => continents.has(continent)),
    countries: distinct(tours.flatMap((tour) => tour.countries)).sort((a, b) =>
      countryName(a).localeCompare(countryName(b), locale),
    ),
    types: distinct(tours.map((tour) => tour.type)),
    aircraftClasses: distinct(tours.map((tour) => tour.aircraftClass)),
    statuses: distinct(tours.map((tour) => tour.status)),
  };
}

/** The filter has a condition set. */
export function isFiltered(filter: TourListFilter): boolean {
  return FilterKeys.some((key) => {
    const value = filter[key];
    return Array.isArray(value) ? value.length > 0 : value !== '';
  });
}

/** One set condition, as a chip that removes it. */
export interface FilterChip {
  readonly key: FilterKey;
  /** The country of a `countries` chip; the value otherwise. */
  readonly value: string;
}

/** The conditions set, in the order of the controls; the source has its own switch. */
export function filterChips(filter: TourListFilter): FilterChip[] {
  return FilterKeys.flatMap((key): FilterChip[] => {
    if (key === 'source') return [];
    const value = filter[key];
    if (Array.isArray(value)) return value.map((country) => ({ key, value: country }));
    return value === '' ? [] : [{ key, value: value as string }];
  });
}

/** The filter without one chip's condition. */
export function withoutChip(filter: TourListFilter, chip: FilterChip): TourListFilter {
  if (chip.key === 'countries') {
    return { ...filter, countries: filter.countries.filter((country) => country !== chip.value) };
  }
  return { ...filter, [chip.key]: NoTourFilter[chip.key] };
}

/** A saved filter (older versions kept one country), anything odd left out. */
export function readSavedFilter(saved: unknown): TourListFilter {
  if (typeof saved !== 'object' || saved === null) return NoTourFilter;
  const fields = saved as Record<string, unknown>;
  const text = (key: string): string =>
    typeof fields[key] === 'string' ? (fields[key] as string) : '';
  const countries = Array.isArray(fields['countries'])
    ? fields['countries'].filter((value): value is string => typeof value === 'string')
    : text('country') === ''
      ? []
      : [text('country')];
  const source = text('source');
  const continent = text('continent');
  return {
    source: Object.values(TourSource).includes(source as TourSource)
      ? (source as TourSource)
      : TourSource.all,
    continent: Object.values(Continent).includes(continent as Continent)
      ? (continent as Continent)
      : '',
    countries,
    type: text('type') as TourListFilter['type'],
    aircraftClass: text('aircraftClass') as TourListFilter['aircraftClass'],
    status: text('status') as TourListFilter['status'],
    legs: tourBand('legs', text('legs')) === undefined ? '' : text('legs'),
    days: tourBand('days', text('days')) === undefined ? '' : text('days'),
    distance: tourBand('distance', text('distance')) === undefined ? '' : text('distance'),
  };
}

/**
 * The country picker's list: those the other filters leave tours in,
 * within the chosen continent, whose name has a word starting with the
 * search ("ger" finds Germany, not Algeria) or whose code it is; the
 * chosen ones always.
 */
export function offeredCountries(
  countries: readonly string[],
  options: {
    readonly chosen: readonly string[];
    readonly counts: ReadonlyMap<string, number>;
    readonly continent: Continent | '';
    readonly search: string;
    readonly countryName: (code: string) => string;
  },
): string[] {
  const needle = options.search.trim().toLocaleLowerCase();
  const named = (code: string): boolean =>
    needle === '' ||
    code.toLocaleLowerCase() === needle ||
    options
      .countryName(code)
      .toLocaleLowerCase()
      .split(/[\s\-–,.()']+/u)
      .some((word) => word.startsWith(needle));
  return [...new Set([...options.chosen, ...countries])].filter(
    (code) =>
      options.chosen.includes(code) ||
      ((options.counts.get(code) ?? 0) > 0 &&
        (options.continent === '' || continentOf(code) === options.continent) &&
        named(code)),
  );
}

/** Stops shown in a row before the rest are summed up. */
export const RowStops = 6;

/**
 * A long route in a row: the first stops, an ellipsis and the last one;
 * `hidden` is how many were left out. Short routes are shown whole.
 */
export function shortRoute(
  route: readonly string[],
  shown: number = RowStops,
): { readonly idents: readonly string[]; readonly hidden: number } {
  if (route.length <= shown) return { idents: route, hidden: 0 };
  const head = route.slice(0, shown - 1);
  return { idents: [...head, '…', route.at(-1) as string], hidden: route.length - shown };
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

/** Where an open tour sits in the list as shown, and the tours on either side. */
export interface TourNeighbours {
  /** 1-based; 0 when the tour is not in the list (filtered out). */
  readonly position: number;
  readonly count: number;
  readonly previous: string | undefined;
  readonly next: string | undefined;
}

export function tourNeighbours(groups: readonly TourGroup[], id: string): TourNeighbours {
  const ids = groups.flatMap((group) => group.tours.map((tour) => tour.id));
  const index = ids.indexOf(id);
  return {
    position: index + 1,
    count: ids.length,
    previous: index > 0 ? ids[index - 1] : undefined,
    next: index >= 0 ? ids[index + 1] : undefined,
  };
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
