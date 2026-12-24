import { describe, expect, it } from 'vitest';
import {
  companionStrip,
  groundClearingFeet,
  legVia,
  pathPosition,
  routeStrip,
  stripPoints,
} from '../route-strip';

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

  it('follows the waypoints, not the straight line', () => {
    const from = { latitude: 0, longitude: 0 };
    const to = { latitude: 0, longitude: 1 };
    const corner = { latitude: 1, longitude: 0.5 };
    const points = stripPoints(from, to, [corner]);
    expect(points.at(-1)?.alongNm).toBeCloseTo(134.3, 0);
    expect(points[0]).toMatchObject({ alongNm: 0, latitude: 0 });
    expect(points.at(-1)?.longitude).toBeCloseTo(1);
    expect(Math.max(...points.map((point) => point.latitude))).toBeGreaterThan(0.98);
    // A waypoint named twice, or on the airport, is no stretch.
    expect(stripPoints(from, to, [from, corner, corner]).at(-1)?.alongNm).toBeCloseTo(134.3, 0);
  });

  it('has none for a leg over 400 NM', () => {
    expect(stripPoints(kyiv, { latitude: 41, longitude: 29 })).toEqual([]);
  });
});

describe('pathPosition', () => {
  const path = [
    { latitude: 0, longitude: 0 },
    { latitude: 1, longitude: 0 },
    { latitude: 1, longitude: 1 },
  ];

  it('tells how far along the way a point is, beside its nearest stretch', () => {
    const second = pathPosition(path, { latitude: 1.05, longitude: 0.5 });
    expect(second?.alongNm).toBeCloseTo(90, 0);
    expect(second?.offNm).toBeCloseTo(3, 0);
  });

  it('keeps a point before the start at the start', () => {
    const before = pathPosition(path, { latitude: -0.1, longitude: 0 });
    expect(before?.alongNm).toBe(0);
    expect(before?.offNm).toBeCloseTo(6, 0);
  });
});

describe('legVia', () => {
  it('takes the IFR route before the waypoints', () => {
    expect(legVia({})).toEqual([]);
    expect(legVia({ waypoints: [kyiv] })).toEqual([kyiv]);
    expect(legVia({ waypoints: [kyiv], ifr: { points: [] } })).toEqual([]);
  });
});

describe('groundClearingFeet', () => {
  it('is 1,000 ft over the ground, rounded up to a hundred', () => {
    expect(groundClearingFeet(4229)).toBe(5300);
    expect(groundClearingFeet(4200)).toBe(5200);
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
