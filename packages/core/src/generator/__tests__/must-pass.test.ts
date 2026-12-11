import { describe, expect, it } from 'vitest';
import { planMustPass } from '../must-pass';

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

  it('has nothing to plan without a leg', () => {
    expect(planMustPass([a], [{ latitude: 50, longitude: 25 }])).toBeUndefined();
  });
});
