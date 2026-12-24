import { describe, expect, it, vi } from 'vitest';
import type { RouteStrip } from '@xtour/core';
import {
  elevationUrl,
  pacedElevation,
  routeTerrainLookup,
  type TerrainStore,
} from '../route-terrain';

const leg = {
  from: { ident: 'UKKK', latitude: 50.4, longitude: 30.45 },
  to: { ident: 'UKKM', latitude: 50.6, longitude: 30.19 },
};

const memoryStore = (): TerrainStore & { kept: Map<string, RouteStrip> } => {
  const kept = new Map<string, RouteStrip>();
  return {
    kept,
    read: async (key) => kept.get(key),
    write: async (key, strip) => {
      kept.set(key, strip);
    },
  };
};

describe('elevationUrl', () => {
  it('lists the latitudes and longitudes', () => {
    expect(elevationUrl([{ latitude: 50, longitude: 30.123456 }])).toBe(
      'https://api.open-meteo.com/v1/elevation?latitude=50.00000&longitude=30.12346',
    );
  });
});

describe('pacedElevation', () => {
  it('waits for room in the minute instead of being refused', async () => {
    let now = 0;
    const sentAt: number[] = [];
    const fetchJson = pacedElevation(
      async () => {
        sentAt.push(now);
        return {};
      },
      {
        now: () => now,
        sleep: async (ms) => {
          now += ms;
        },
      },
    );
    const url = elevationUrl(Array.from({ length: 100 }, () => leg.from));
    for (let index = 0; index < 11; index += 1) await fetchJson(url);
    expect(sentAt).toEqual([0, 0, 0, 0, 0, 60_000, 60_000, 60_000, 60_000, 60_000, 120_000]);
  });
});

describe('routeTerrainLookup', () => {
  it('asks once per leg and keeps the strip', async () => {
    const fetchJson = vi.fn(async (url: string) => {
      const count = new URL(url).searchParams.get('latitude')?.split(',').length ?? 0;
      return { elevation: Array.from({ length: count }, (_, index) => 100 + index) };
    });
    const store = memoryStore();
    const lookup = routeTerrainLookup({ fetchJson, store });
    const strip = await lookup(leg);
    expect(strip?.samples.length).toBeGreaterThan(2);
    expect(strip?.highest.alongNm).toBe(strip?.distanceNm);
    await lookup(leg);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(store.kept.has('UKKK_UKKM')).toBe(true);
    // Another run reads it from the store.
    const again = routeTerrainLookup({ fetchJson, store });
    expect(await again(leg)).toEqual(strip);
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });

  it('looks along the waypoints and keeps that way apart from the straight one', async () => {
    const urls: URL[] = [];
    const fetchJson = vi.fn(async (url: string) => {
      urls.push(new URL(url));
      const count = new URL(url).searchParams.get('latitude')?.split(',').length ?? 0;
      return { elevation: Array.from({ length: count }, () => 100) };
    });
    const store = memoryStore();
    const lookup = routeTerrainLookup({ fetchJson, store });
    const straight = await lookup(leg);
    const via = [{ latitude: 51, longitude: 30.3 }];
    const around = await lookup({ ...leg, via });
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(around?.distanceNm).toBeGreaterThan((straight?.distanceNm ?? 0) * 2);
    expect(straight?.path).toBeUndefined();
    expect(around?.path).toHaveLength(3);
    const latitudes = urls[1]?.searchParams.get('latitude')?.split(',').map(Number) ?? [];
    expect(Math.max(...latitudes)).toBeGreaterThan(50.95);
    expect([...store.kept.keys()]).toEqual([
      'UKKK_UKKM',
      expect.stringMatching(/^UKKK_UKKM_[0-9a-f]{16}$/),
    ]);
  });

  it('fails on an answer without heights and tries again next time', async () => {
    const fetchJson = vi.fn(async () => ({ error: true }));
    const lookup = routeTerrainLookup({ fetchJson });
    await expect(lookup(leg)).rejects.toThrow();
    await expect(lookup(leg)).rejects.toThrow();
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('has no strip for a long leg', async () => {
    const fetchJson = vi.fn();
    const far = { ...leg, to: { ident: 'LTFM', latitude: 41.26, longitude: 28.74 } };
    expect(await routeTerrainLookup({ fetchJson })(far)).toBeNull();
    expect(fetchJson).not.toHaveBeenCalled();
  });
});
