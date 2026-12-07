import { describe, expect, it } from 'vitest';
import { drawnCollection } from '../draw-layers';

const kinds = (corners: readonly (readonly [number, number])[]) =>
  drawnCollection(corners).features.map((feature) => feature.geometry.type);

describe('an area drawn on the map', () => {
  it('shows the corners, a line from two, and a closed polygon from three', () => {
    expect(kinds([])).toEqual([]);
    expect(kinds([[24, 49]])).toEqual(['Point']);
    expect(
      kinds([
        [24, 49],
        [25, 49],
      ]),
    ).toEqual(['LineString', 'Point', 'Point']);
    const area = drawnCollection([
      [24, 49],
      [25, 49],
      [25, 50],
    ]);
    expect(area.features[0]?.geometry).toEqual({
      type: 'Polygon',
      coordinates: [
        [
          [24, 49],
          [25, 49],
          [25, 50],
          [24, 49],
        ],
      ],
    });
  });
});
