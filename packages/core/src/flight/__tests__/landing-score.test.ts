import { describe, expect, it } from 'vitest';
import type { LandingFacts } from '../../badge/flight-facts';
import { landingStars } from '../landing-score';

const landing = (sinkRateFpm: number | null, extra: Partial<LandingFacts> = {}): LandingFacts => ({
  sinkRateFpm,
  crosswindKnots: null,
  night: null,
  visibilitySm: null,
  precipitation: null,
  bounces: 0,
  gearUp: false,
  ...extra,
});

describe('landingStars', () => {
  it('gives stars by the sink rate', () => {
    expect([50, 100, 200, 350, 700].map((fpm) => landingStars(landing(fpm), false))).toEqual([
      5, 4, 3, 2, 1,
    ]);
  });

  it('asks a softer touch of a helicopter', () => {
    expect(landingStars(landing(50), true)).toBe(4);
    expect(landingStars(landing(25), true)).toBe(5);
  });

  it('caps by G and takes a star per bounce, never below one', () => {
    expect(landingStars(landing(50, { gForce: 2 }), false)).toBe(3);
    expect(landingStars(landing(50, { gForce: 2.7 }), false)).toBe(2);
    expect(landingStars(landing(50, { bounces: 2 }), false)).toBe(3);
    expect(landingStars(landing(700, { bounces: 3 }), false)).toBe(1);
  });

  it('has none when the sink rate is not known', () => {
    expect(landingStars(landing(null), false)).toBeNull();
  });
});
