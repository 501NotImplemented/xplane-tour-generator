import { describe, expect, it } from 'vitest';
import { FoodLimit, fieldEateries, type OverpassElement } from '../field-food';

const field = { latitude: 50, longitude: 24 };
/** About 111 m per 0.001° of latitude. */
const north = (meters: number): number => 50 + meters / 111_195;

describe('places to eat at a field', () => {
  it('keeps named places near the field, nearest first, each once', () => {
    const elements: OverpassElement[] = [
      {
        type: 'node',
        id: 1,
        lat: north(900),
        lon: 24,
        tags: { amenity: 'restaurant', name: 'Far' },
      },
      {
        type: 'node',
        id: 2,
        lat: north(200),
        lon: 24,
        tags: { amenity: 'cafe', name: 'Crew Café' },
      },
      {
        type: 'way',
        id: 3,
        center: { lat: north(250), lon: 24 },
        tags: { amenity: 'cafe', name: 'Crew café' },
      },
      { type: 'node', id: 4, lat: north(300), lon: 24, tags: { amenity: 'cafe' } },
      { type: 'node', id: 5, lat: north(400), lon: 24, tags: { amenity: 'bank', name: 'Bank' } },
      {
        type: 'node',
        id: 6,
        lat: north(FoodLimit.radiusMeters + 500),
        lon: 24,
        tags: { amenity: 'pub', name: 'Too far' },
      },
    ];
    const found = fieldEateries(field, elements);
    expect(found.map((eatery) => eatery.name)).toEqual(['Crew Café', 'Far']);
    expect(found[0]).toMatchObject({ kind: 'cafe', onField: true, osm: 'node/2' });
    expect(found[1]?.onField).toBe(false);
  });

  it('names a place in the UI language when OpenStreetMap has it', () => {
    const found = fieldEateries(
      field,
      [
        {
          type: 'node',
          id: 7,
          lat: 50,
          lon: 24,
          tags: { amenity: 'restaurant', name: 'Ресторан', 'name:en': 'Restaurant' },
        },
      ],
      'en',
    );
    expect(found[0]?.name).toBe('Restaurant');
  });

  it('shows a few at most', () => {
    const many = Array.from({ length: 12 }, (_, id) => ({
      type: 'node',
      id,
      lat: north(id * 10),
      lon: 24,
      tags: { amenity: 'restaurant', name: `R${id}` },
    }));
    expect(fieldEateries(field, many)).toHaveLength(FoodLimit.shown);
  });
});
