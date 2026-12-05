import { AircraftClassId, type GeneratorAirport } from '@xtour/core';
import { describe, expect, it } from 'vitest';
import {
  instrumentPool,
  withIfrRoutes,
  withoutIfrRoutes,
  type NavdataSource,
} from '../navdata-source';
import { testNavdata } from './navdata-fixture';
import { sampleTour } from './tour-fixture';

describe('navdata source', () => {
  it('gives every leg an IFR route with a cruise level', async () => {
    const tour = await withIfrRoutes(sampleTour(), testNavdata());
    const route = tour?.legs[0]?.ifr;
    expect(route).toMatchObject({ cycle: '2612', sid: null, star: null, cruiseFeet: 4000 });
    expect(route?.routeString).toMatch(/^(DCT|NORTX T999 SOUTX)$/);
    expect(withoutIfrRoutes(tour ?? sampleTour()).legs[0]).not.toHaveProperty('ifr');
  });

  it('says when there is no navdata', async () => {
    const none: NavdataSource = { ...testNavdata(), database: () => Promise.resolve(undefined) };
    expect(await withIfrRoutes(sampleTour(), none)).toBeUndefined();
  });

  it('keeps IFR classes to airports with approaches', () => {
    const pool = ['EDFE', 'EDFM', 'EDFZ'].map((ident) => ({ ident }) as GeneratorAirport);
    const idents = (list: readonly GeneratorAirport[]) => list.map((airport) => airport.ident);
    const approaches = new Set(['EDFM']);
    expect(idents(instrumentPool(pool, AircraftClassId.jet, approaches, ['EDFE']))).toEqual([
      'EDFE',
      'EDFM',
    ]);
    expect(idents(instrumentPool(pool, AircraftClassId.lightPiston, approaches, []))).toHaveLength(
      3,
    );
    expect(idents(instrumentPool(pool, AircraftClassId.jet, undefined, []))).toHaveLength(3);
  });
});
