import { describe, expect, it } from 'vitest';
import { companionStrip, routeStrip, stripPoints } from '../route-strip';

const kyiv = { latitude: 50.45, longitude: 30.52 };

describe('stripPoints', () => {
  it('samples a leg along its great circle, at most 100 times', () => {
    const points = stripPoints(kyiv, { latitude: 50.45, longitude: 33 });
    expect(points).toHaveLength(100);
    expect(points[0]?.alongNm).toBe(0);
    expect(points[0]?.latitude).toBeCloseTo(50.45);
    expect(points.at(-1)?.longitude).toBeCloseTo(33);
  });

  it('samples a short hop a quarter of a mile apart', () => {
    expect(stripPoints(kyiv, { latitude: 50.46, longitude: 30.52 })).toHaveLength(4);
  });

  it('has none for a leg over 400 NM', () => {
    expect(stripPoints(kyiv, { latitude: 41, longitude: 29 })).toEqual([]);
  });
});

describe('routeStrip', () => {
  it('turns the heights into feet and finds the highest ground', () => {
    const points = [
      { ...kyiv, alongNm: 0 },
      { ...kyiv, alongNm: 5 },
      { ...kyiv, alongNm: 10 },
    ];
    expect(routeStrip(points, [100, 1000, -3])).toEqual({
      distanceNm: 10,
      samples: [
        { alongNm: 0, elevationFeet: 328 },
        { alongNm: 5, elevationFeet: 3281 },
        { alongNm: 10, elevationFeet: 0 },
      ],
      highest: { alongNm: 5, elevationFeet: 3281 },
    });
  });

  it('has none when the heights do not match the points', () => {
    expect(routeStrip([{ ...kyiv, alongNm: 0 }], [])).toBeUndefined();
  });
});

describe('companionStrip', () => {
  const strip = {
    distanceNm: 10,
    samples: [
      { alongNm: 0, elevationFeet: 500 },
      { alongNm: 5, elevationFeet: 3000 },
      { alongNm: 10, elevationFeet: 800 },
    ],
    highest: { alongNm: 5, elevationFeet: 3000 },
  };

  it('puts the aircraft on the strip and finds the highest ground ahead', () => {
    expect(companionStrip(strip, { alongNm: 2.04, altitudeFeet: 4500.4 })).toMatchObject({
      aircraft: { alongNm: 2, altitudeFeet: 4500 },
      highestAhead: { alongNm: 5, elevationFeet: 3000 },
    });
    expect(companionStrip(strip, { alongNm: 6, altitudeFeet: 4500 }).highestAhead).toEqual({
      alongNm: 10,
      elevationFeet: 800,
    });
  });

  it('has no aircraft off the leg', () => {
    expect(companionStrip(strip, { alongNm: -3, altitudeFeet: 4500 })).toMatchObject({
      aircraft: null,
      highestAhead: null,
    });
  });
});
