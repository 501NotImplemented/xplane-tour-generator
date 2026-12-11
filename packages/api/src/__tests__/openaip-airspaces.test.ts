import { describe, expect, it } from 'vitest';
import { AirspaceKind, AirspaceSource, AltitudeDatum, AltitudeUnit } from '@xtour/core';
import {
  airspacesFromPage,
  airspacesLookup,
  type AirspaceStore,
  type CountryAirspaces,
} from '../openaip-airspaces';

// As openAIP gives them (checked against the German data, 2026-12-05).
const item = (name: string, type: number, ring: number[][], icaoClass = 3) => ({
  _id: name,
  name,
  type,
  icaoClass,
  country: 'DE',
  geometry: { type: 'Polygon', coordinates: [ring] },
  lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
  upperLimit: { value: 65, unit: 6, referenceDatum: 2 },
});
// Around EDFE, on the way to EDFM (south).
const ctrRing = [
  [8.5, 49.6],
  [8.8, 49.6],
  [8.8, 50.0],
  [8.5, 50.0],
  [8.5, 49.6],
];
const ctr = item('CTR FRANKFURT', 4, ctrRing);
const fir = item('LANGEN FIR', 10, [
  [5, 47],
  [15, 47],
  [15, 55],
  [5, 55],
  [5, 47],
]);

const from = { ident: 'EDFE', latitude: 49.9608, longitude: 8.6436, country: 'DE' };
const to = { ident: 'EDFM', latitude: 49.4728, longitude: 8.5142, country: 'DE' };

function memoryStore(): AirspaceStore & { kept: Map<string, CountryAirspaces> } {
  const kept = new Map<string, CountryAirspaces>();
  return {
    kept,
    read: async (country) => kept.get(country),
    write: async (airspaces) => void kept.set(airspaces.country, airspaces),
  };
}

describe('airspaces from openAIP', () => {
  it('reads a page, drops the FIR and broken entries, and names the codes', () => {
    const read = airspacesFromPage({
      totalPages: 1,
      items: [ctr, fir, { name: 'BROKEN', type: 4 }, null],
    });
    expect(read.totalPages).toBe(1);
    expect(read.airspaces).toEqual([
      {
        name: 'CTR FRANKFURT',
        kind: AirspaceKind.ctr,
        icaoClass: 'D',
        lower: { value: 0, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground },
        upper: { value: 65, unit: AltitudeUnit.flightLevel, datum: AltitudeDatum.standard },
        polygon: ctrRing,
      },
    ]);
    expect(airspacesFromPage({ items: [item('X', 99, ctrRing, 8)] })).toMatchObject({
      airspaces: [{ kind: AirspaceKind.other, icaoClass: null }],
    });
  });

  it('fetches a country once, keeps it, and finds the leg’s airspaces', async () => {
    const store = memoryStore();
    const asked: string[] = [];
    const lookup = airspacesLookup({
      apiKey: () => 'key',
      fetchWithKey: async (url, key) => {
        asked.push(url);
        expect(key).toBe('key');
        return { totalPages: 1, items: [ctr, fir] };
      },
      store,
      now: () => new Date('2026-12-05T00:00:00Z'),
    });
    const found = await lookup(from, to);
    expect(found.source).toBe(AirspaceSource.openAip);
    expect(found.airspaces.map((airspace) => airspace.name)).toEqual(['CTR FRANKFURT']);
    expect(found.airspaces[0]?.entryNm).toBe(0);
    await lookup(from, to);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('country=DE');
    expect(store.kept.get('DE')?.airspaces).toHaveLength(1);
  });

  it('also fetches the countries the leg flies over', async () => {
    const asked: string[] = [];
    const lookup = airspacesLookup({
      apiKey: () => 'key',
      fetchWithKey: async (url) => {
        asked.push(url);
        return { totalPages: 1, items: [] };
      },
      store: memoryStore(),
      now: () => new Date('2026-12-05T00:00:00Z'),
      countriesOnTheWay: async () => ['SK'],
    });
    await lookup({ ...from, country: 'PL' }, { ...to, country: 'HU' });
    expect(asked.map((url) => /country=([A-Z]{2})/.exec(url)?.[1])).toEqual(['PL', 'SK', 'HU']);
  });

  it('asks for a key when there is none', async () => {
    const lookup = airspacesLookup({
      apiKey: () => null,
      fetchWithKey: async () => {
        throw new Error('not asked');
      },
      store: memoryStore(),
      now: () => new Date(),
    });
    expect(await lookup(from, to)).toEqual({ source: AirspaceSource.noKey, airspaces: [] });
  });
});
