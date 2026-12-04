import { describe, expect, it } from 'vitest';
import type { GeneratorAirport, RouteCandidate } from '@xtour/core';
import { routeBounds, routeFeatures } from '../route-layers';

const airport = (ident: string, longitude: number, latitude: number): GeneratorAirport => ({
  ident,
  name: ident,
  latitude,
  longitude,
  kind: 'land',
  closed: false,
  isoCountry: 'DE',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  runways: [],
});

const alternate = (ident: string, longitude: number, latitude: number) => ({
  ident,
  name: ident,
  latitude,
  longitude,
  distanceNm: 10,
  bearingTrue: 90,
  longestRunwayMeters: 800,
});

const base = airport('EDFE', 8.6, 49.9);
const loop: RouteCandidate = {
  airports: [base, airport('EDFM', 8.5, 49.5), airport('EDGS', 8.1, 50.7), base],
  legs: [
    {
      from: 'EDFE',
      to: 'EDFM',
      distanceNm: 25,
      courseTrue: 190,
      alternates: [alternate('EDFZ', 8.2, 49.9)],
    },
    {
      from: 'EDFM',
      to: 'EDGS',
      distanceNm: 75,
      courseTrue: 340,
      alternates: [alternate('EDFE', 8.6, 49.9)],
    },
    {
      from: 'EDGS',
      to: 'EDFE',
      distanceNm: 60,
      courseTrue: 140,
      alternates: [alternate('EDFZ', 8.2, 49.9), alternate('EDKV', 7.0, 50.9)],
    },
  ],
  totalNm: 160,
  score: {
    legFit: 1,
    variety: 1,
    scenery: 1,
    gaSuitability: 1,
    alternates: 1,
    spread: 1,
    total: 1,
  },
  warnings: [],
};

describe('route layers', () => {
  it('draws nothing without a candidate', () => {
    const features = routeFeatures(undefined);
    expect(features.line.features).toHaveLength(0);
    expect(features.stops.features).toHaveLength(0);
    expect(routeBounds(features)).toBeUndefined();
  });

  it('numbers stops in flying order and keeps the loop base as stop 0', () => {
    const features = routeFeatures(loop);
    expect(features.line.features[0]?.geometry.coordinates).toHaveLength(4);
    expect(features.stops.features.map((feature) => feature.properties.label)).toEqual([
      '0 EDFE',
      '1 EDFM',
      '2 EDGS',
    ]);
  });

  it('shows each alternate once and leaves out airports on the route', () => {
    const features = routeFeatures(loop);
    expect(features.alternates.features.map((feature) => feature.properties.ident)).toEqual([
      'EDFZ',
      'EDKV',
    ]);
  });

  it('bounds the stops and the alternates', () => {
    expect(routeBounds(routeFeatures(loop))).toEqual([7.0, 49.5, 8.6, 50.9]);
  });
});
