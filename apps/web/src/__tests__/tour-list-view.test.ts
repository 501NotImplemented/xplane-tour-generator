import { describe, expect, it } from 'vitest';
import { AircraftClassId, TourStatus, TourType, type TourSummary } from '@xtour/core';
import {
  countryNamer,
  filterChips,
  filterTours,
  isFiltered,
  NoTourFilter,
  offeredCountries,
  readSavedFilter,
  shortRoute,
  sortTours,
  tourFacetCounts,
  tourFacets,
  TourSort,
  TourSource,
  tourNeighbours,
  withoutChip,
  type GroupLabels,
} from '../tour-list-view';
import { Continent } from '../country-continents';

const tour = (
  name: string,
  countries: string[],
  extra: Partial<TourSummary> = {},
): TourSummary => ({
  id: name,
  name,
  type: TourType.radialLoop,
  tags: [],
  favorite: false,
  status: TourStatus.planned,
  aircraftClass: AircraftClassId.stol,
  route: [],
  countries,
  totalNm: 100,
  days: 1,
  legs: 3,
  updatedAt: '2026-12-01T00:00:00Z',
  ...extra,
});

const Tours = [
  tour('Kyiv loop', ['UA']),
  tour('Alaska in January', ['US'], {
    type: TourType.pointToPoint,
    aircraftClass: AircraftClassId.lightPiston,
    totalNm: 600,
    updatedAt: '2026-12-05T00:00:00Z',
  }),
  tour('Around Frankfurt', ['DE'], { status: TourStatus.completed, totalNm: 50 }),
  tour('Carpathians', ['UA', 'PL'], {
    totalNm: 300,
    legs: 12,
    days: 3,
    origin: { site: 'flightsim.to', author: 'Someone' },
  }),
  tour('Hand-made', []),
];

const english = countryNamer('en');
const Labels: GroupLabels = {
  country: english,
  noCountry: 'No country',
  type: (type) => type,
  aircraft: (classId) => classId,
};

describe('tour list', () => {
  it('offers only the values the tours have, countries by name', () => {
    const facets = tourFacets(Tours, english, 'en');
    expect(facets.countries).toEqual(['DE', 'PL', 'UA', 'US']);
    expect(facets.continents).toEqual([Continent.europe, Continent.northAmerica]);
    expect(facets.types).toEqual([TourType.radialLoop, TourType.pointToPoint]);
    expect(facets.statuses).toEqual([TourStatus.planned, TourStatus.completed]);
  });

  it('filters by source, continent, any of the countries, type, aircraft, status and length', () => {
    const names = (filter: Partial<typeof NoTourFilter>) =>
      filterTours(Tours, { ...NoTourFilter, ...filter }).map((t) => t.name);
    expect(names({ countries: ['PL'] })).toEqual(['Carpathians']);
    expect(names({ countries: ['PL', 'DE'] })).toEqual(['Around Frankfurt', 'Carpathians']);
    expect(names({ countries: ['UA'], type: TourType.radialLoop })).toEqual([
      'Kyiv loop',
      'Carpathians',
    ]);
    expect(names({ continent: Continent.northAmerica })).toEqual(['Alaska in January']);
    expect(names({ source: TourSource.community })).toEqual(['Carpathians']);
    expect(names({ source: TourSource.mine })).toHaveLength(Tours.length - 1);
    expect(names({ aircraftClass: AircraftClassId.lightPiston })).toEqual(['Alaska in January']);
    expect(names({ status: TourStatus.completed })).toEqual(['Around Frankfurt']);
    expect(names({ legs: '11-21' })).toEqual(['Carpathians']);
    expect(names({ days: '2-4' })).toEqual(['Carpathians']);
    expect(names({ distance: '300-1000' })).toEqual(['Alaska in January', 'Carpathians']);
    expect(names({ legs: 'no-such-band' })).toHaveLength(Tours.length);
    expect(names({})).toHaveLength(Tours.length);
  });

  it('counts what each choice would give, the other filters kept', () => {
    const counts = tourFacetCounts(Tours, { ...NoTourFilter, countries: ['UA'] });
    // The countries count without their own choice: every country stays offered.
    expect(counts.countries.get('DE')).toBe(1);
    expect(counts.countries.get('UA')).toBe(2);
    // The other filters count within Ukraine.
    expect(counts.sources.get(TourSource.all)).toBe(2);
    expect(counts.sources.get(TourSource.community)).toBe(1);
    expect(counts.legs.get('1-6')).toBe(1);
    expect(counts.continents.get(Continent.europe)).toBe(2);
    expect(counts.continents.get(Continent.northAmerica)).toBeUndefined();
  });

  it('shows the set conditions as chips that each remove one', () => {
    const filter = {
      ...NoTourFilter,
      source: TourSource.mine,
      countries: ['UA', 'PL'],
      legs: '1-6',
    };
    expect(isFiltered(filter)).toBe(true);
    expect(isFiltered(NoTourFilter)).toBe(false);
    const chips = filterChips(filter);
    expect(chips).toEqual([
      { key: 'countries', value: 'UA' },
      { key: 'countries', value: 'PL' },
      { key: 'legs', value: '1-6' },
    ]);
    expect(withoutChip(filter, { key: 'countries', value: 'UA' }).countries).toEqual(['PL']);
    expect(withoutChip(filter, { key: 'legs', value: '1-6' }).legs).toBe('');
  });

  it('reads a saved filter, an older one with a single country too', () => {
    expect(readSavedFilter({ country: 'UA', status: TourStatus.planned })).toMatchObject({
      countries: ['UA'],
      status: TourStatus.planned,
      source: TourSource.all,
    });
    expect(readSavedFilter({ source: 'odd', legs: 'odd', countries: ['PL', 3] })).toMatchObject({
      source: TourSource.all,
      legs: '',
      countries: ['PL'],
    });
    expect(readSavedFilter(null)).toBe(NoTourFilter);
  });

  it('offers the countries of the continent whose name has a word starting with the search', () => {
    const counts = new Map([
      ['DE', 3],
      ['DZ', 1],
      ['NE', 1],
      ['PL', 0],
    ]);
    const offered = (search: string, continent: Continent | '' = '', chosen: string[] = []) =>
      offeredCountries(['DE', 'DZ', 'NE', 'PL'], {
        chosen,
        counts,
        continent,
        search,
        countryName: english,
      });
    expect(offered('ger')).toEqual(['DE']);
    expect(offered('')).toEqual(['DE', 'DZ', 'NE']);
    expect(offered('', Continent.europe)).toEqual(['DE']);
    expect(offered('dz')).toEqual(['DZ']);
    expect(offered('xyz', '', ['PL'])).toEqual(['PL']);
  });

  it('cuts long routes in a row to the first stops and the last', () => {
    expect(shortRoute(['A', 'B', 'C'])).toEqual({ idents: ['A', 'B', 'C'], hidden: 0 });
    const long = Array.from({ length: 20 }, (_, index) => `S${index}`);
    expect(shortRoute(long)).toEqual({
      idents: ['S0', 'S1', 'S2', 'S3', 'S4', '…', 'S19'],
      hidden: 14,
    });
  });

  it('groups by the departure country, headings and tours by name', () => {
    const groups = sortTours(Tours, TourSort.country, Labels, 'en');
    expect(groups.map((group) => group.heading)).toEqual([
      'Germany',
      'No country',
      'Ukraine',
      'United States',
    ]);
    expect(groups[2]?.tours.map((t) => t.name)).toEqual(['Carpathians', 'Kyiv loop']);
  });

  it('gives one list for recent, name and distance', () => {
    const one = (sort: TourSort) => {
      const groups = sortTours(Tours, sort, Labels, 'en');
      expect(groups).toHaveLength(1);
      expect(groups[0]?.heading).toBeNull();
      return groups[0]?.tours.map((t) => t.name);
    };
    expect(one(TourSort.recent)?.[0]).toBe('Alaska in January');
    expect(one(TourSort.name)?.[0]).toBe('Alaska in January');
    expect(one(TourSort.distance)?.[0]).toBe('Around Frankfurt');
    expect(sortTours([], TourSort.name, Labels, 'en')).toEqual([]);
  });

  it("finds an open tour's neighbours across the groups as shown", () => {
    const groups = sortTours(Tours, TourSort.country, Labels, 'en');
    // Germany: Around Frankfurt; No country: Hand-made; Ukraine: Carpathians, Kyiv loop; …
    expect(tourNeighbours(groups, 'Hand-made')).toEqual({
      position: 2,
      count: 5,
      previous: 'Around Frankfurt',
      next: 'Carpathians',
    });
    expect(tourNeighbours(groups, 'Around Frankfurt').previous).toBeUndefined();
    expect(tourNeighbours(groups, 'Alaska in January').next).toBeUndefined();
    expect(tourNeighbours(groups, 'gone')).toEqual({
      position: 0,
      count: 5,
      previous: undefined,
      next: undefined,
    });
  });

  it('names countries in the UI language', () => {
    expect(countryNamer('uk')('UA')).toBe('Україна');
    expect(countryNamer('en')('XX')).toBe('XX');
  });
});
