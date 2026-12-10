import { describe, expect, it } from 'vitest';
import { coverageRoute } from '../coverage-view';

describe('the coverage map', () => {
  it('draws the visited airports, the pairs flown as done, and the countries', () => {
    const route = coverageRoute({
      places: [
        { ident: 'UKKK', latitude: 50.4, longitude: 30.45 },
        { ident: 'UKLL', latitude: 49.81, longitude: 23.96 },
      ],
      routes: [['UKKK', 'UKLL']],
      countries: [{ code: 'UA', airports: 2 }],
    });
    expect(route).toMatchObject({
      airports: [{ ident: 'UKKK' }, { ident: 'UKLL' }],
      segments: [['UKKK', 'UKLL']],
      doneSegments: [['UKKK', 'UKLL']],
      areas: ['UA'],
    });
  });

  it('draws nothing before the first flight', () => {
    expect(coverageRoute({ places: [], routes: [], countries: [] })).toBeUndefined();
  });
});
