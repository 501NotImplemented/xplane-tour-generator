import { describe, expect, it } from 'vitest';
import { areaCollection } from '../area-layers';

describe('area outlines on the map', () => {
  it('makes one MultiPolygon feature per country or region', () => {
    const ring: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ];
    const collection = areaCollection([
      { code: 'ZZ', name: 'Testland', polygons: [[ring]] },
      { code: 'ZZ-01', name: 'North', polygons: [[ring], [ring, ring]] },
    ]);
    expect(collection.features.map((feature) => feature.properties?.['code'])).toEqual([
      'ZZ',
      'ZZ-01',
    ]);
    expect(collection.features[1]?.geometry).toEqual({
      type: 'MultiPolygon',
      coordinates: [[ring], [ring, ring]],
    });
    expect(areaCollection([]).features).toEqual([]);
  });
});
