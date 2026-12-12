import { describe, expect, it } from 'vitest';
import type { GeneratorAirport, RouteCandidate } from '@xtour/core';
import { acrossDateLine, routeBounds, routeFeatures } from '../route-layers';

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
  military: false,
  runways: [],
});

const alternate = (ident: string, longitude: number, latitude: number) => ({
  ident,
  name: ident,
  latitude,
  longitude,
  distanceNm: 10,
  bearingTrue: 90,
  bearingMagnetic: 87,
  longestRunwayMeters: 800,
});

const leg = (from: string, to: string, alternates: ReturnType<typeof alternate>[]) => ({
  from,
  to,
  distanceNm: 50,
  courseTrue: 90,
  courseMagnetic: 87,
  variation: 3,
  departAt: '2027-06-15T08:00:00.000Z',
  arriveAt: '2027-06-15T08:42:00.000Z',
  minutes: 42,
  alternates,
});

const base = airport('EDFE', 8.6, 49.9);
const loop: RouteCandidate = {
  airports: [base, airport('EDFM', 8.5, 49.5), airport('EDGS', 8.1, 50.7), base],
  legs: [
    leg('EDFE', 'EDFM', [alternate('EDFZ', 8.2, 49.9)]),
    leg('EDFM', 'EDGS', [alternate('EDFE', 8.6, 49.9)]),
    leg('EDGS', 'EDFE', [alternate('EDFZ', 8.2, 49.9), alternate('EDKV', 7.0, 50.9)]),
  ],
  totalNm: 160,
  flightMinutes: 126,
  days: 1,
  score: {
    legFit: 1,
    variety: 1,
    scenery: 1,
    gaSuitability: 1,
    alternates: 1,
    spread: 1,
    daylight: 1,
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

  it('draws a leg with an IFR route along its points', () => {
    const point = { ident: 'WEST1', region: 'ED', kind: 'fix' as const, airway: null };
    const features = routeFeatures({
      ...loop,
      legs: [
        {
          ...(loop.legs[0] as (typeof loop.legs)[number]),
          ifr: { points: [{ ...point, latitude: 49.7, longitude: 8.55 }] },
        },
      ],
    });
    expect(features.line.features[0]?.geometry.coordinates.slice(0, 3)).toEqual([
      [8.6, 49.9],
      [8.55, 49.7],
      [8.5, 49.5],
    ]);
  });

  it('draws a loop out of one airport through its waypoints', () => {
    const base = loop.airports[0] as (typeof loop.airports)[number];
    const features = routeFeatures({
      airports: [base, base],
      legs: [
        {
          alternates: [],
          waypoints: [
            { latitude: 50.2, longitude: 9.1 },
            { latitude: 50.4, longitude: 8.2 },
          ],
        },
      ],
    });
    expect(features.line.features[0]?.geometry.coordinates).toEqual([
      [base.longitude, base.latitude],
      [9.1, 50.2],
      [8.2, 50.4],
      [base.longitude, base.latitude],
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

  it('draws a network line by line, the flown ones marked done', () => {
    const features = routeFeatures({
      airports: [base, airport('EDDF', 8.57, 50.03), airport('EDDS', 9.22, 48.69)],
      legs: [],
      segments: [['EDFE', 'EDDF']],
      doneSegments: [['EDFE', 'EDDS']],
    });
    expect(features.line.features.map((feature) => feature.properties)).toEqual([
      { done: false, current: false },
      { done: true },
    ]);
    expect(features.stops.features[0]?.properties.label).toBe('EDFE');
  });
});

describe('acrossDateLine', () => {
  it('crosses the date line the short way, Petropavlovsk to Adak and on', () => {
    expect(
      acrossDateLine([
        [158.45, 53.17],
        [-176.65, 51.88],
        [-170, 52],
      ]),
    ).toEqual([
      [158.45, 53.17],
      [183.35, 51.88],
      [190, 52],
    ]);
    expect(
      acrossDateLine([
        [10, 50],
        [20, 51],
      ]),
    ).toEqual([
      [10, 50],
      [20, 51],
    ]);
  });
});

describe('a grand tour drawn whole', () => {
  const part = {
    airports: [
      { ident: 'EPPR', name: 'EPPR', latitude: 54.2, longitude: 18.7 },
      { ident: 'EPEL', name: 'EPEL', latitude: 54.1, longitude: 19.4 },
    ],
    legs: [],
    context: [
      {
        points: [
          [19.4, 54.1],
          [21.1, 52.2],
          [16.9, 51.1],
        ] as const,
        done: false,
      },
      {
        points: [
          [18.0, 50.0],
          [18.7, 54.2],
        ] as const,
        done: true,
      },
    ],
  };

  // Reported: Great Loop of Poland showed 3 of its 22 legs, only the part to fly now.
  it('draws the other parts as lines too, the one to fly now apart', () => {
    const features = routeFeatures(part);
    expect(features.context.features.map((line) => line.properties.done)).toEqual([false, true]);
    expect(features.context.features[0]?.geometry.coordinates).toHaveLength(3);
    expect(features.line.features[0]?.properties).toEqual({ done: false, current: true });
  });

  it('fits the view to the whole tour, not only the current part', () => {
    expect(routeBounds(routeFeatures(part))).toEqual([16.9, 50.0, 21.1, 54.2]);
  });

  it('keeps an ordinary tour in the route colour, with no other parts', () => {
    const features = routeFeatures({ airports: part.airports, legs: [] });
    expect(features.context.features).toEqual([]);
    expect(features.line.features[0]?.properties).toEqual({ done: false, current: false });
  });
});
