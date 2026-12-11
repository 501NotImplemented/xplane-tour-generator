import { describe, expect, it } from 'vitest';
import type { TrackPoint } from '@xtour/core';
import { profileShape } from '../AltitudeProfile';

const point = (seconds: number, altitude: number): TrackPoint =>
  [seconds, 50, 8, altitude, 100, 0, 0, 100] as TrackPoint;

describe('profileShape', () => {
  it('draws altitude over time, the lowest at the bottom and the highest at the top', () => {
    const shape = profileShape([point(0, 1000), point(50, 3000), point(100, 1000)]);
    expect(shape).toEqual({
      path: 'M0 100L0 100L500 0L1000 100L1000 100L1000 100Z',
      lowestFeet: 1000,
      highestFeet: 3000,
    });
  });

  it('has none without two moments', () => {
    expect(profileShape([point(0, 1000)])).toBeUndefined();
    expect(profileShape([point(0, 1000), point(0, 1200)])).toBeUndefined();
  });
});
