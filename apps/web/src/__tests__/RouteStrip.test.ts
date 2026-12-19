import { describe, expect, it } from 'vitest';
import { stripShape, terrainClearance } from '../RouteStrip';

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

describe('terrainClearance', () => {
  it('tells a plan below the ground from one only close above it', () => {
    // LOWS to XLI001Q: planned at 6,500 ft, the ground reaches 8,589 ft.
    expect(terrainClearance(6500, 8589)).toEqual({ kind: 'below', minimumFeet: 9600 });
    expect(terrainClearance(8589, 8589)).toEqual({ kind: 'below', minimumFeet: 9600 });
    expect(terrainClearance(9000, 8589)).toEqual({ kind: 'low', minimumFeet: 9600 });
    expect(terrainClearance(9600, 8589)).toEqual({ kind: 'clear' });
    expect(terrainClearance(undefined, 8589)).toEqual({ kind: 'clear' });
  });
});
