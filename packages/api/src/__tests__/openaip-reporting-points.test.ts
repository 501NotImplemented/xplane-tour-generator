import { describe, expect, it } from 'vitest';
import { ReportingPointSource } from '@xtour/core';
import {
  pointsFromPage,
  reportingPointsLookup,
  type CountryPoints,
  type ReportingPointStore,
} from '../openaip-reporting-points';

const point = (name: string, longitude: number, latitude: number, compulsory = false) => ({
  _id: name,
  name,
  compulsory,
  country: 'DE',
  geometry: { type: 'Point', coordinates: [longitude, latitude] },
});

const from = { ident: 'EDFE', latitude: 49.9608, longitude: 8.6436, country: 'DE' };
const to = { ident: 'EDFM', latitude: 49.4728, longitude: 8.5142, country: 'DE' };

function memoryStore(): ReportingPointStore & { kept: Map<string, CountryPoints> } {
  const kept = new Map<string, CountryPoints>();
  return {
    kept,
    read: async (country) => kept.get(country),
    write: async (points) => void kept.set(points.country, points),
  };
}

describe('reporting points from openAIP', () => {
  it('reads a page: GeoJSON order is longitude, latitude', () => {
    expect(
      pointsFromPage({
        totalPages: 2,
        items: [point('ECHO', 8.6, 49.9, true), { name: 'BROKEN' }, null],
      }),
    ).toEqual({
      points: [{ name: 'ECHO', latitude: 49.9, longitude: 8.6, compulsory: true }],
      totalPages: 2,
    });
  });

  it('says so without a key and asks nothing', async () => {
    const calls: string[] = [];
    const lookup = reportingPointsLookup({
      apiKey: () => null,
      fetchWithKey: async (url) => void calls.push(url),
      store: memoryStore(),
      now: () => new Date('2026-12-05T00:00:00Z'),
    });
    expect(await lookup(from, to)).toEqual({ source: ReportingPointSource.noKey, points: [] });
    expect(calls).toEqual([]);
  });

  it('fetches a country page by page with the key, then keeps it for a month', async () => {
    const calls: { url: string; key: string }[] = [];
    const store = memoryStore();
    let now = new Date('2026-12-05T00:00:00Z');
    const lookup = reportingPointsLookup({
      apiKey: () => 'secret',
      fetchWithKey: async (url, key) => {
        calls.push({ url, key });
        const page = new URL(url).searchParams.get('page');
        return page === '1'
          ? { totalPages: 2, items: [point('ECHO', 8.65, 50.0, true)] }
          : { totalPages: 2, items: [point('FAR', 13.4, 52.5)] };
      },
      store,
      now: () => now,
    });
    const found = await lookup(from, to);
    expect(found.source).toBe(ReportingPointSource.openAip);
    expect(found.points.map((entry) => [entry.name, entry.airport, entry.compulsory])).toEqual([
      ['ECHO', 'EDFE', true],
    ]);
    expect(calls.map((call) => new URL(call.url).searchParams.get('country'))).toEqual([
      'DE',
      'DE',
    ]);
    expect(calls[0]?.key).toBe('secret');
    expect(store.kept.get('DE')?.points).toHaveLength(2);

    await lookup(from, to);
    expect(calls).toHaveLength(2);
    now = new Date('2027-01-10T00:00:00Z');
    await lookup(from, to);
    expect(calls).toHaveLength(4);
  });
});
