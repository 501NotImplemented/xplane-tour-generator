import { describe, expect, it } from 'vitest';
import { mustPassPull, pendingPlaces, planMustPass } from '../must-pass';

const a = { latitude: 50, longitude: 24 };
const b = { latitude: 50, longitude: 26 };
const c = { latitude: 51, longitude: 26 };

describe('planMustPass', () => {
  it('puts each point on the leg it bends least, in the order flown', () => {
    const far = { name: 'Far', latitude: 50.05, longitude: 25.6 };
    const near = { name: 'Near', latitude: 50.05, longitude: 24.4 };
    const north = { latitude: 50.6, longitude: 26.05, radiusNm: 1 };
    const plan = planMustPass([a, b, c], [far, north, near]);
    expect(plan?.waypoints.map((list) => list.map((w) => w.name))).toEqual([
      ['Near', 'Far'],
      [null],
    ]);
    expect(plan?.waypoints[1]?.[0]?.radiusNm).toBe(1);
    expect(plan?.paths[0]).toEqual([
      { latitude: 50.05, longitude: 24.4 },
      { latitude: 50.05, longitude: 25.6 },
    ]);
    expect(plan?.detourNm).toBeGreaterThan(0);
    expect(plan?.detourNm).toBeLessThan(2);
  });

  it('keeps the code of an airport given as a place', () => {
    const plan = planMustPass([a, b], [{ ident: 'UKLL', latitude: 50.05, longitude: 24.4 }]);
    expect(plan?.waypoints[0]?.[0]?.ident).toBe('UKLL');
  });

  it('has nothing to plan without a leg', () => {
    expect(planMustPass([a], [{ latitude: 50, longitude: 25 }])).toBeUndefined();
  });
});

describe('steering toward places', () => {
  const place = { latitude: 50.02, longitude: 25 };

  it('pulls toward a stop whose leg passes a place, less the more it bends', () => {
    expect(mustPassPull(a, b, [place], 100)).toBeGreaterThan(0.95);
    expect(mustPassPull(a, c, [place], 100)).toBeLessThan(mustPassPull(a, b, [place], 100));
    expect(mustPassPull(a, b, [], 100)).toBe(0);
  });

  it('forgets a place once a leg passes it', () => {
    expect(pendingPlaces([a], [place], 5)).toEqual([place]);
    expect(pendingPlaces([a, b], [place], 5)).toEqual([]);
    expect(pendingPlaces([a, c], [place], 5)).toEqual([place]);
  });
});
