import { describe, expect, it } from 'vitest';
import type { AirportDetail } from '../../airports/airport';
import type { RecorderStatus } from '../../flight/flight-types';
import type { Tour, TourLeg } from '../../tour/tour-types';
import { companionState, currentLegIndex } from '../companion-state';

const leg = (from: string, to: string, positioning = false): TourLeg =>
  ({
    from,
    to,
    distanceNm: 40,
    courseTrue: 200,
    courseMagnetic: 197,
    variation: 3,
    departAt: '2027-06-15T07:00:00.000Z',
    arriveAt: '2027-06-15T07:40:00.000Z',
    minutes: 40,
    alternates: [
      {
        ident: 'EDFZ',
        name: 'Mainz',
        latitude: 49.97,
        longitude: 8.15,
        distanceNm: 12,
        bearingTrue: 300,
        bearingMagnetic: 297,
        longestRunwayMeters: 1000,
      },
    ],
    waypoints: [],
    rules: null,
    booklet: null,
    ...(positioning ? { positioning: true } : {}),
  }) as TourLeg;

const tour = {
  id: 'tour-1',
  name: 'Rhine',
  stops: [
    { ident: 'EDFE', name: 'Egelsbach' },
    { ident: 'EDFM', name: 'Mannheim' },
    { ident: 'EDFZ', name: 'Mainz' },
  ],
  legs: [leg('EDFE', 'EDFM'), leg('EDFM', 'EDFZ', true)],
  rules: { legOrder: 'strict' },
  progress: {
    status: 'in-progress',
    completedLegs: [0],
    legs: [
      {
        index: 0,
        from: 'EDFE',
        to: 'EDFM',
        outcome: 'completed',
        evidence: 'verified',
        diversionTo: null,
        flightId: null,
        at: '2027-06-15T08:00:00Z',
      },
    ],
  },
} as unknown as Tour;

const status: RecorderStatus = {
  enabled: true,
  state: 'airborne',
  activeTourId: 'tour-1',
  testFly: false,
  current: {
    startedAt: '2027-06-15T09:00:00Z',
    airborneSeconds: 1500,
    distanceNm: 21.4,
    departure: 'EDFM',
    startedAirborne: false,
  },
  lastFlight: null,
} as RecorderStatus;

const detail = {
  ident: 'EDFZ',
  name: 'Mainz-Finthen',
  elevationFeet: 761,
  runways: [{ kind: 'land', name: '08', lengthMeters: 1000, widthMeters: 30, surface: 'asphalt' }],
  frequencies: [{ kind: 'unicom', megahertz: 122.6, name: 'Finthen Info' }],
} as unknown as AirportDetail;

const metar = {
  station: 'EDFZ',
  stationName: null,
  distanceNm: 0,
  raw: 'METAR EDFZ 150920Z 27008KT CAVOK 18/09 Q1018',
  observedAt: '2027-06-15T09:20:00Z',
  flightCategory: 'VFR',
};

describe('the companion state', () => {
  it('shows the first leg not flown, the destination from the database, and its weather', () => {
    const state = companionState({
      tour,
      status,
      airport: (ident) => (ident === 'EDFZ' ? detail : undefined),
      metar,
      now: new Date('2027-06-15T09:30:00Z'),
    });
    expect(state.tour).toMatchObject({ name: 'Rhine', legs: 2, completed: 1 });
    expect(state.flight).toEqual({
      state: 'airborne',
      airborneMinutes: 25,
      distanceNm: 21.4,
      departure: 'EDFM',
    });
    expect(state.current?.index).toBe(1);
    expect(state.current?.positioning).toBe(true);
    expect(state.current?.to).toMatchObject({ name: 'Mainz-Finthen', elevationFeet: 761 });
    expect(state.current?.to.frequencies[0]?.megahertz).toBe(122.6);
    // Not in the database: the tour's own name, nothing else known.
    expect(state.current?.from).toMatchObject({ name: 'Mannheim', elevationFeet: null });
    expect(state.next).toBeNull();
    expect(state.metar?.raw).toContain('CAVOK');
    expect(state.checklist.map((line) => line.outcome)).toEqual(['completed', null]);
  });

  it('shows nothing of a tour when none is active, and no leg when all are flown', () => {
    const none = companionState({
      tour: undefined,
      status: { ...status, current: null },
      airport: () => undefined,
      metar,
      now: new Date(),
    });
    expect(none).toMatchObject({ tour: null, flight: null, current: null, metar: null });
    expect(
      currentLegIndex({ ...tour, progress: { ...tour.progress, completedLegs: [0, 1] } }),
    ).toBeUndefined();
  });
});
