import { describe, expect, it } from 'vitest';
import { AircraftClassId, TestTourTag, TourStatus, TourType, type TourSummary } from '@xtour/core';
import {
  countryNamer,
  filterChips,
  filterTours,
  isFiltered,
  NoTourFilter,
  offeredCountries,
  readSavedFilter,
  shortRoute,
  arrangeTours,
  foldedGroups,
  groupsOf,
  readSavedView,
  tourSequence,
  toursInProgress,
  DefaultTourListView,
  TourGrouping,
  TourOrder,
  tourFacetCounts,
  tourFacets,
  sourceOf,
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
  continent: (continent) => continent,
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

  it("keeps the test tours the app adds apart from the pilot's own, as examples", () => {
    const example = tour('Alaska', ['US'], { tags: [TestTourTag] });
    const tours = [tour('Kyiv loop', ['UA']), example];
    expect(sourceOf(example)).toBe(TourSource.examples);
    const counts = tourFacetCounts(tours, NoTourFilter);
    expect(counts.sources.get(TourSource.mine)).toBe(1);
    expect(counts.sources.get(TourSource.examples)).toBe(1);
  });

  it('keeps the World VFR tours that come with the app apart, as their own source', () => {
    const world = tour('Antonov Trail', ['UA'], { tags: ['built-in', 'world-vfr', 'vfr'] });
    const tours = [tour('Kyiv loop', ['UA']), world];
    expect(sourceOf(world)).toBe(TourSource.world);
    const counts = tourFacetCounts(tours, NoTourFilter);
    expect(counts.sources.get(TourSource.mine)).toBe(1);
    expect(counts.sources.get(TourSource.world)).toBe(1);
    expect(filterTours(tours, { ...NoTourFilter, source: TourSource.world })).toEqual([world]);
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

  const byName = { grouping: TourGrouping.none, order: TourOrder.name, descending: false };
  const names = (groups: ReturnType<typeof arrangeTours>) =>
    tourSequence(groups).map((t) => t.name);

  it('groups by continent, then country; each country on its own, one tour or many', () => {
    const groups = arrangeTours(Tours, DefaultTourListView, Labels, 'en');
    // Europe: Germany 1, Ukraine 2 (Carpathians starts in UA); North America: US.
    expect(groups.map((group) => group.heading)).toEqual(['EU', 'NA', 'No country']);
    const europe = groups[0];
    expect(europe?.count).toBe(3);
    expect(europe?.groups.map((group) => [group.heading, group.count])).toEqual([
      ['Germany', 1],
      ['Ukraine', 2],
    ]);
    const lone = arrangeTours(
      [...Tours, tour('Paris', ['FR']), tour('Rome', ['IT'])],
      DefaultTourListView,
      Labels,
      'en',
    );
    expect(lone[0]?.groups.map((group) => [group.heading, group.count])).toEqual([
      ['France', 1],
      ['Germany', 1],
      ['Italy', 1],
      ['Ukraine', 2],
    ]);
  });

  it('orders by the figure chosen, either way, favourites first', () => {
    expect(names(arrangeTours(Tours, byName, Labels, 'en'))[0]).toBe('Alaska in January');
    const distance = { ...byName, order: TourOrder.distance };
    expect(names(arrangeTours(Tours, distance, Labels, 'en'))[0]).toBe('Around Frankfurt');
    expect(names(arrangeTours(Tours, { ...distance, descending: true }, Labels, 'en'))[0]).toBe(
      'Alaska in January',
    );
    const legs = { ...byName, order: TourOrder.legs, descending: true };
    expect(names(arrangeTours(Tours, legs, Labels, 'en'))[0]).toBe('Carpathians');
    const favourite = [...Tours, tour('Zebra', ['UA'], { favorite: true })];
    expect(names(arrangeTours(favourite, byName, Labels, 'en'))[0]).toBe('Zebra');
    const progress = [
      tour('Half', [], { legs: 4, legsFlown: 2 }),
      tour('Most', [], { legs: 4, legsFlown: 3 }),
    ];
    expect(
      names(
        arrangeTours(
          progress,
          { ...byName, order: TourOrder.progress, descending: true },
          Labels,
          'en',
        ),
      ),
    ).toEqual(['Most', 'Half']);
    expect(arrangeTours([], byName, Labels, 'en')).toEqual([]);
  });

  it('reads a saved view, and the old single sort', () => {
    expect(readSavedView('recent')).toEqual({
      grouping: TourGrouping.none,
      order: TourOrder.updated,
      descending: true,
    });
    expect(readSavedView({ grouping: 'type', order: 'legs' })).toEqual({
      grouping: TourGrouping.type,
      order: TourOrder.legs,
      descending: false,
    });
    expect(readSavedView(null)).toEqual(DefaultTourListView);
  });

  it('finds the groups that hold a tour, and the tours in progress', () => {
    const groups = arrangeTours(Tours, DefaultTourListView, Labels, 'en');
    expect(groupsOf(groups, 'Kyiv loop')).toEqual(['continent:EU', 'continent:EU/UA']);
    expect(groupsOf(groups, 'gone')).toEqual([]);
    const flying = [
      tour('Old', [], { status: TourStatus.inProgress, updatedAt: '2026-12-01T00:00:00Z' }),
      tour('New', [], { status: TourStatus.inProgress, updatedAt: '2026-12-09T00:00:00Z' }),
      tour('Idle', []),
    ];
    expect(toursInProgress(flying).map((t) => t.name)).toEqual(['New', 'Old']);
  });

  it('folds continents and their countries until the pilot opens them', () => {
    const groups = arrangeTours(Tours, DefaultTourListView, Labels, 'en');
    const folded = foldedGroups(groups, new Set());
    expect(['continent:EU', 'continent:NA', 'continent:-'].every((id) => folded.has(id))).toBe(
      true,
    );
    // Countries start folded too.
    expect(folded.has('continent:EU/UA')).toBe(true);
    const opened = foldedGroups(groups, new Set(['continent:EU', 'continent:EU/UA']));
    expect(opened.has('continent:EU')).toBe(false);
    expect(opened.has('continent:EU/UA')).toBe(false);
    expect(opened.has('continent:EU/DE')).toBe(true);
    const flat = arrangeTours(
      Tours,
      { ...DefaultTourListView, grouping: TourGrouping.none },
      Labels,
      'en',
    );
    expect(foldedGroups(flat, new Set()).size).toBe(0);
  });

  it("finds an open tour's neighbours across the groups as shown", () => {
    const groups = arrangeTours(Tours, DefaultTourListView, Labels, 'en');
    // EU: Germany: Around Frankfurt; Ukraine: Carpathians, Kyiv loop; NA: Alaska; No country: Hand-made
    expect(tourNeighbours(groups, 'Carpathians')).toEqual({
      position: 2,
      count: 5,
      previous: 'Around Frankfurt',
      next: 'Kyiv loop',
    });
    expect(tourNeighbours(groups, 'Around Frankfurt').previous).toBeUndefined();
    expect(tourNeighbours(groups, 'Hand-made').next).toBeUndefined();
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
