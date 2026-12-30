import { describe, expect, it } from 'vitest';
import { nearbyPlaces, nearbyPlacesLookup, placesQuery } from '../wikidata-places';

const answer = (...places: [string, string][]) => ({
  results: {
    bindings: places.map(([name, km]) => ({
      placeLabel: { value: name },
      distance: { value: km },
    })),
  },
});

describe('named places at a point (Wikidata)', () => {
  it('asks around the point for features, sights and settlements', () => {
    const query = placesQuery({ latitude: 54.3954, longitude: -164.7432 });
    expect(query).toContain('"Point(-164.74320 54.39540)"^^geo:wktLiteral');
    expect(query).toContain('wikibase:radius "2"');
    expect(query).toContain('wd:Q39594');
    expect(query).toContain('wd:Q39715');
  });

  it('leaves out items without a name', () => {
    expect(nearbyPlaces(answer(['Q49379821', '0.5'], ['Summer Bay', '1.19']))).toEqual([
      { name: 'Summer Bay', distanceKm: 1.19 },
    ]);
  });

  it('says so when there is no answer', async () => {
    const lookup = nearbyPlacesLookup(async () => {
      throw new Error('timeout');
    });
    await expect(lookup({ latitude: 1, longitude: 2 })).rejects.toThrow('timeout');
  });
});
