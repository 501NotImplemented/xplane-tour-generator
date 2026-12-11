import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fieldFoodLookup, folderFoodStore, foodQuery } from '../overpass-food';

const field = { ident: 'UKLL', latitude: 49.8125, longitude: 23.9561 };
let folder: string | undefined;
afterEach(async () => {
  if (folder !== undefined) await rm(folder, { recursive: true, force: true });
  folder = undefined;
});

describe('places to eat from OpenStreetMap', () => {
  it('asks for named places to eat around the field', () => {
    const query = foodQuery(field);
    expect(query).toMatch(/\[bbox:49\.79\d+,23\.92\d+,49\.83\d+,23\.98\d+\]/);
    expect(query).toContain('restaurant|cafe');
    expect(query).toContain('["name"]');
  });

  it('looks a field up once, then reads it from the store', async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'food-'));
    const asked: string[] = [];
    const answer = {
      elements: [
        {
          type: 'node',
          id: 1,
          lat: 49.8126,
          lon: 23.9561,
          tags: { amenity: 'cafe', name: 'Apron' },
        },
      ],
    };
    const options = {
      fetchJson: async (url: string) => {
        asked.push(url);
        return answer;
      },
      store: folderFoodStore(folder),
      now: () => new Date('2027-06-15T10:00:00Z'),
    };
    const first = await fieldFoodLookup(options)(field, 'en');
    expect(first.eateries.map((eatery) => eatery.name)).toEqual(['Apron']);
    expect(asked[0]).toMatch(/^https:\/\/overpass-api\.de\/api\/interpreter\?data=/);
    // A new run reads the file, not the network.
    const again = await fieldFoodLookup(options)(field, 'en');
    expect(again).toEqual(first);
    expect(asked).toHaveLength(1);
  });

  it('asks once more when the first answer fails', async () => {
    const asked: string[] = [];
    const found = await fieldFoodLookup({
      fetchJson: async (url: string) => {
        asked.push(new URL(url).hostname);
        if (asked.length === 1) throw new Error('504');
        return { elements: [] };
      },
      retryPauseMs: 0,
    })(field, 'en');
    expect(found.eateries).toEqual([]);
    expect(asked).toEqual(['overpass-api.de', 'overpass-api.de']);
  });

  it('forgets a failed lookup, to try again', async () => {
    let calls = 0;
    const lookup = fieldFoodLookup({
      fetchJson: async () => {
        calls += 1;
        // Every attempt of the first lookup fails.
        if (calls <= 3) throw new Error('504');
        return { elements: [] };
      },
      retryPauseMs: 0,
    });
    await expect(lookup(field, 'en')).rejects.toThrow('504');
    expect((await lookup(field, 'en')).eateries).toEqual([]);
  });
});
