import { describe, expect, it } from 'vitest';
import { SightKind } from '@xtour/core';
import {
  findLegSights,
  findSightCandidates,
  quarters,
  legSightsLookup,
  sightsFromAnswer,
  sightsQuery,
  type SightStoreEntry,
} from '../wikidata-sights';

const row = (
  id: string,
  label: string,
  kind: string,
  coord: string,
  links: number,
  article?: string,
) => ({
  item: { value: `http://www.wikidata.org/entity/${id}` },
  itemLabel: { value: label },
  kind: { value: `http://www.wikidata.org/entity/${kind}` },
  coord: { value: coord },
  links: { value: String(links) },
  ...(article === undefined ? {} : { article: { value: article } }),
});

// Frankfurt-Egelsbach to Mannheim, past Frankenstein Castle.
const from = { ident: 'EDFE', latitude: 49.9608, longitude: 8.6436 };
const to = { ident: 'EDFM', latitude: 49.4728, longitude: 8.5142 };

describe('sights from Wikidata', () => {
  it('asks for the classes in boxes, in the languages given, and nothing unsafe', () => {
    const query = sightsQuery({ south: 49, west: 8, north: 50, east: 9 }, ['uk', 'en', 'x"y']);
    expect(query).toContain('wd:Q23413');
    expect(query).toContain('"Point(8.000000 49.000000)"^^geo:wktLiteral');
    expect(query).toContain('wikibase:language "uk,en"');
    expect(query).toContain('<https://uk.wikipedia.org/>');
    expect(query).not.toContain('x"y');
  });

  it('reads the answer and drops rows without a name or a known class', () => {
    const found = sightsFromAnswer({
      results: {
        bindings: [
          row(
            'Q1',
            'Замок',
            'Q23413',
            'Point(8.6683 49.7933)',
            18,
            'https://uk.wikipedia.org/wiki/X',
          ),
          row('Q2', 'Q2', 'Q23413', 'Point(8.6 49.7)', 9),
          row('Q3', 'River', 'Q4022', 'Point(8.6 49.7)', 90),
          row('Q4', 'Lake', 'Q23397', 'nowhere', 9),
        ],
      },
    });
    expect(found).toEqual([
      {
        id: 'Q1',
        name: 'Замок',
        kind: SightKind.castle,
        latitude: 49.7933,
        longitude: 8.6683,
        url: 'https://uk.wikipedia.org/wiki/X',
        sitelinks: 18,
      },
    ]);
    expect(sightsFromAnswer({ nothing: true })).toEqual([]);
  });

  it('asks a box that fails again in quarters, and keeps a partial answer out of the store', async () => {
    let calls = 0;
    const flaky = async () => {
      calls += 1;
      if (calls === 1 || calls === 3) throw new Error('timeout');
      return {
        results: {
          bindings: [row('Q1', 'Frankenstein Castle', 'Q23413', 'Point(8.6683 49.7933)', 18)],
        },
      };
    };
    const found = await findSightCandidates(from, to, 'en', flaky);
    expect(found.complete).toBe(false);
    expect(found.candidates.length).toBeGreaterThan(0);
    const kept: string[] = [];
    calls = 0;
    const lookup = legSightsLookup({
      fetchJson: flaky,
      store: { read: async () => undefined, write: async (key) => void kept.push(key) },
    });
    expect((await lookup({ from, to }, 'en')).map((sight) => sight.name)).toEqual([
      'Frankenstein Castle',
    ]);
    expect(kept).toEqual([]);
    await expect(
      findSightCandidates(from, to, 'en', async () => {
        throw new Error('down');
      }),
    ).rejects.toThrow('down');
    expect(quarters({ south: 0, west: 0, north: 2, east: 2 })[3]).toEqual({
      south: 1,
      west: 1,
      north: 2,
      east: 2,
    });
  });

  it('places what it finds against the leg and asks once per leg and language', async () => {
    const urls: string[] = [];
    const fetchJson = async (url: string) => {
      urls.push(url);
      return {
        results: {
          bindings: [row('Q1', 'Frankenstein Castle', 'Q23413', 'Point(8.6683 49.7933)', 18)],
        },
      };
    };
    const sights = await findLegSights(from, to, 'en', fetchJson);
    expect(sights.map((entry) => entry.name)).toEqual(['Frankenstein Castle']);
    const perLeg = urls.length;
    expect(perLeg).toBeGreaterThan(1); // a query per box
    expect(sights[0]?.url).toBe('https://www.wikidata.org/wiki/Q1');
    expect(urls[0]).toMatch(/^https:\/\/query\.wikidata\.org\/sparql\?query=/);
    const kept = new Map<string, SightStoreEntry>();
    const store = {
      read: async (key: string) => kept.get(key),
      write: async (key: string, entry: SightStoreEntry) => void kept.set(key, entry),
    };
    const now = () => new Date('2026-12-05T00:00:00Z');
    const lookup = legSightsLookup({ fetchJson, store, now });
    await lookup({ from, to }, 'uk');
    await lookup({ from, to }, 'uk');
    expect(urls).toHaveLength(2 * perLeg);
    // The next run finds them on disk.
    await legSightsLookup({ fetchJson, store, now })({ from, to }, 'uk');
    expect(urls).toHaveLength(2 * perLeg);
    expect([...kept.keys()]).toEqual(['EDFE|EDFM|uk']);
    expect(await findLegSights(from, { ...to, latitude: 30 }, 'en', fetchJson)).toEqual([]);
  });
});
