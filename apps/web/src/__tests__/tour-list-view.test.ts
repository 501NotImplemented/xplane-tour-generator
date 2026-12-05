import { describe, expect, it } from 'vitest';
import { AircraftClassId, TourStatus, TourType, type TourSummary } from '@xtour/core';
import {
  countryNamer,
  filterTours,
  NoTourFilter,
  sortTours,
  tourFacets,
  TourSort,
  type GroupLabels,
} from '../tour-list-view';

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
  tour('Carpathians', ['UA', 'PL'], { totalNm: 300 }),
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
    expect(facets.types).toEqual([TourType.radialLoop, TourType.pointToPoint]);
    expect(facets.statuses).toEqual([TourStatus.planned, TourStatus.completed]);
  });

  it('filters by any country of the route, type, aircraft and status', () => {
    const names = (filter: Partial<typeof NoTourFilter>) =>
      filterTours(Tours, { ...NoTourFilter, ...filter }).map((t) => t.name);
    expect(names({ country: 'PL' })).toEqual(['Carpathians']);
    expect(names({ country: 'UA', type: TourType.radialLoop })).toEqual([
      'Kyiv loop',
      'Carpathians',
    ]);
    expect(names({ aircraftClass: AircraftClassId.lightPiston })).toEqual(['Alaska in January']);
    expect(names({ status: TourStatus.completed })).toEqual(['Around Frankfurt']);
    expect(names({})).toHaveLength(Tours.length);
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

  it('names countries in the UI language', () => {
    expect(countryNamer('uk')('UA')).toBe('Україна');
    expect(countryNamer('en')('XX')).toBe('XX');
  });
});
