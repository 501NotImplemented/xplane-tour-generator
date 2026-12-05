import { describe, expect, it } from 'vitest';
import type { CatalogTour, CatalogView } from '@xtour/core';
import {
  CatalogAction,
  NoCatalogFilter,
  catalogAction,
  catalogFacets,
  catalogUrlFrom,
  filterCatalog,
} from '../catalog-view';

const tour = (changes: Partial<CatalogTour>): CatalogTour => ({
  id: 'a',
  version: '1.0.0',
  name: 'Hessen loop',
  titles: { uk: 'Коло над Гессеном' },
  description: 'Castles and rivers.',
  authors: ['Pilot'],
  license: 'CC-BY-4.0',
  languages: ['en', 'uk'],
  countries: ['DE'],
  aircraftClass: 'light-piston',
  type: 'radial-loop',
  route: ['EDFE', 'EDOV', 'EDFE'],
  legs: 5,
  totalNm: 559,
  flightMinutes: 300,
  days: 2,
  tags: [],
  updatedAt: '2026-12-05T00:00:00Z',
  package: { path: 'tours/a.xtour', sha256: '0', bytes: 1 },
  installedVersion: null,
  update: false,
  ...changes,
});

const views: CatalogView[] = [
  {
    url: 'https://one.example/index.json',
    name: 'One',
    fetchedAt: null,
    error: null,
    tours: [
      tour({}),
      tour({
        id: 'b',
        name: 'Alaska',
        route: ['PAMR', 'PAMX'],
        description: 'Glaciers.',
        countries: ['US'],
        languages: ['en'],
        totalNm: 1200,
        titles: {},
      }),
    ],
  },
];

describe('the catalog list', () => {
  it('filters by words in any language, country, language and length', () => {
    const ids = (filter: Partial<typeof NoCatalogFilter>) =>
      filterCatalog(views, { ...NoCatalogFilter, ...filter }, 'uk').map((listed) => listed.tour.id);
    expect(ids({})).toEqual(['a', 'b']);
    expect(ids({ text: 'гессен' })).toEqual(['a']);
    expect(ids({ text: 'edov castles' })).toEqual(['a']);
    expect(ids({ country: 'US' })).toEqual(['b']);
    expect(ids({ language: 'uk' })).toEqual(['a']);
    expect(ids({ maxNm: 600 })).toEqual(['a']);
  });

  it('offers the facets the tours have', () => {
    expect(catalogFacets(views)).toEqual({
      countries: ['DE', 'US'],
      aircraftClasses: ['light-piston'],
      languages: ['en', 'uk'],
    });
  });

  it('tells download, update and in-library apart', () => {
    expect(catalogAction(tour({}))).toBe(CatalogAction.download);
    expect(catalogAction(tour({ installedVersion: '1.0.0', update: true }))).toBe(
      CatalogAction.update,
    );
    expect(catalogAction(tour({ installedVersion: '1.0.0' }))).toBe(CatalogAction.inLibrary);
  });

  it('completes an address typed without its scheme', () => {
    expect(catalogUrlFrom(' example.org/index.json ')).toBe('https://example.org/index.json');
    expect(catalogUrlFrom('http://127.0.0.1/index.json')).toBe('http://127.0.0.1/index.json');
  });
});
