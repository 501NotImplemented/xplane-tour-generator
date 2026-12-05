import { describe, expect, it } from 'vitest';
import { pathData, project, viewAround } from '../booklet-map';

const stops = [
  { latitude: 50.0, longitude: 8.6 },
  { latitude: 52.4, longitude: 11.9 },
];

describe('booklet map', () => {
  it('holds every stop inside the picture with a margin', () => {
    const view = viewAround(stops, 1000, 620);
    for (const stop of stops) {
      const [x, y] = project(view, stop.longitude, stop.latitude);
      expect(x).toBeGreaterThan(50);
      expect(x).toBeLessThan(950);
      expect(y).toBeGreaterThan(30);
      expect(y).toBeLessThan(590);
    }
  });

  it('draws only what is in view', () => {
    const view = viewAround(stops, 1000, 620);
    const near = {
      type: 'LineString',
      coordinates: [
        [9, 51],
        [10, 51],
      ],
    };
    const far = {
      type: 'Polygon',
      coordinates: [
        [
          [100, 0],
          [101, 0],
          [101, 1],
          [100, 0],
        ],
      ],
    };
    const data = pathData(view, [near, far]);
    expect(data.startsWith('M')).toBe(true);
    expect(data.split('M')).toHaveLength(2);
    expect(data.endsWith('Z')).toBe(false);
  });
});
