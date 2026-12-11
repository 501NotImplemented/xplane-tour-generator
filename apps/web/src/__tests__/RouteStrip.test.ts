import { describe, expect, it } from 'vitest';
import { stripShape } from '../RouteStrip';

const strip = {
  distanceNm: 10,
  samples: [
    { alongNm: 0, elevationFeet: 0 },
    { alongNm: 5, elevationFeet: 3000 },
    { alongNm: 10, elevationFeet: 0 },
  ],
  highest: { alongNm: 5, elevationFeet: 3000 },
};

describe('stripShape', () => {
  it('draws the ground under the head room of the highest point', () => {
    const shape = stripShape(strip, undefined);
    expect(shape.path).toBe('M0 100L0 100L500 17L1000 100L1000 100Z');
    expect(shape.x(5)).toBe(500);
  });

  it('makes room for a planned altitude above the ground', () => {
    const shape = stripShape(strip, 5000);
    expect(shape.y(5000)).toBeCloseTo(100 / 6);
  });
});
