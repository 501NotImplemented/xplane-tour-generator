import { describe, expect, it } from 'vitest';
import { MetersPerNauticalMile } from '../geo.constants';
import { centroid, greatCircleDistanceMeters } from '../great-circle';

describe('greatCircleDistanceMeters', () => {
  it('is zero for the same point', () => {
    const point = { latitude: 50.4, longitude: 30.45 };
    expect(greatCircleDistanceMeters(point, point)).toBe(0);
  });

  it('measures UKKK to UKLL as about 251 NM', () => {
    const kyiv = { latitude: 50.401944, longitude: 30.451944 };
    const lviv = { latitude: 49.809722, longitude: 23.958333 };
    const nauticalMiles = greatCircleDistanceMeters(kyiv, lviv) / MetersPerNauticalMile;
    expect(nauticalMiles).toBeGreaterThan(250);
    expect(nauticalMiles).toBeLessThan(253);
  });

  it('measures a runway from its two ends (ENRM 04/22, about 950 m)', () => {
    const end04 = { latitude: 64.8336974, longitude: 11.1362131 };
    const end22 = { latitude: 64.8401283, longitude: 11.1494643 };
    expect(greatCircleDistanceMeters(end04, end22)).toBeCloseTo(950, -2);
  });
});

describe('centroid', () => {
  it('averages the points and has no answer for none', () => {
    expect(
      centroid([
        { latitude: 10, longitude: 20 },
        { latitude: 12, longitude: 22 },
      ]),
    ).toEqual({ latitude: 11, longitude: 21 });
    expect(centroid([])).toBeUndefined();
  });
});
