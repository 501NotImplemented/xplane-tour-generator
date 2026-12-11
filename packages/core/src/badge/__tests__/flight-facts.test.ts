import { describe, expect, it } from 'vitest';
import { FlightEndReason, FlightEventKind, FlightFormat } from '../../flight/flight.constants';
import type { FlightRecord, TrackPoint } from '../../flight/flight-types';
import { GlobeLine } from '../badge.constants';
import { factsOfFlight, factsOfLogbook, localDayOf } from '../flight-facts';

const point = (seconds: number, latitude: number, longitude: number, altitude = 3000): TrackPoint =>
  [seconds, latitude, longitude, altitude, 100, 90, 0, 100] as TrackPoint;

function record(extra: Partial<FlightRecord> = {}): FlightRecord {
  return {
    format: FlightFormat.name,
    formatVersion: FlightFormat.version,
    id: 'f1',
    startedAt: '2026-12-24T09:00:00.000Z',
    endedAt: '2026-12-24T10:00:00.000Z',
    endReason: FlightEndReason.fullStop,
    startedAirborne: false,
    aircraft: { icao: 'c172', tailNumber: 'N1', relativePath: 'a.acf', maxWeightKg: 1100 },
    departure: { latitude: 0, longitude: 0, ident: 'ukll', name: null },
    arrival: { latitude: 0, longitude: 0, ident: 'UKLN', name: null },
    takeoffs: 1,
    touchdowns: 1,
    airborneSeconds: 5400,
    distanceNm: 120,
    maxAltitudeFeet: 3000,
    events: [],
    track: [],
    validation: null,
    application: 'test',
    ...extra,
  } as FlightRecord;
}

describe('factsOfFlight', () => {
  it('keeps airports, hours, type and the real local day', () => {
    const facts = factsOfFlight(record(), 'Europe/Kyiv');
    expect(facts).toMatchObject({
      id: 'f1',
      evidence: 'track',
      from: 'UKLL',
      to: 'UKLN',
      landings: 1,
      hours: 1.5,
      aircraftIcao: 'C172',
      localDay: '2026-12-24',
      weekday: 4,
      crashed: false,
    });
  });

  it('gives nothing for a flight with a teleport or a replay', () => {
    expect(
      factsOfFlight(record({ events: [{ kind: FlightEventKind.teleport, at: 10 }] })),
    ).toBeUndefined();
    expect(
      factsOfFlight(record({ events: [{ kind: FlightEventKind.replay, at: 10 }] })),
    ).toBeUndefined();
  });

  it('finds the lines crossed and the hidden places passed', () => {
    const facts = factsOfFlight(
      record({
        track: [
          point(0, -0.2, -0.2),
          point(1, 0.2, 0.2),
          point(2, 37.24, -115.81),
          point(3, 27.99, 86.93, 30_000),
          point(4, 66.4, 179.9),
          point(5, 66.7, -179.9),
          point(6, 25, -70),
        ],
      }),
    );
    expect(facts?.lines).toEqual(
      expect.arrayContaining([
        GlobeLine.equator,
        GlobeLine.primeMeridian,
        GlobeLine.dateLine,
        GlobeLine.arcticCircle,
      ]),
    );
    expect(facts?.places).toEqual(expect.arrayContaining(['area-51', 'everest', 'bermuda']));
  });

  it('does not count Everest from below its summit', () => {
    const facts = factsOfFlight(record({ track: [point(0, 27.99, 86.93, 20_000)] }));
    expect(facts?.places).not.toContain('everest');
  });

  it('times a crash from the last take-off and leaves no landing', () => {
    const facts = factsOfFlight(
      record({
        endReason: FlightEndReason.crashed,
        startedAt: '2026-12-24T09:00:00.000Z',
        endedAt: '2026-12-24T09:02:00.000Z',
        events: [{ kind: FlightEventKind.takeoff, at: 80 }],
      }),
    );
    expect(facts).toMatchObject({
      crashed: true,
      crashAfterTakeoffSeconds: 40,
      to: null,
      landings: 0,
    });
  });
});

describe('factsOfFlight, with the badge telemetry', () => {
  const touchdown = (at: number, extra: object = {}) => ({
    kind: FlightEventKind.touchdown,
    at,
    sinkRateFpm: 50,
    crosswindKnots: 12,
    sunPitchDegrees: -12,
    visibilitySm: 2,
    precipitation: 0.6,
    temperatureC: -22,
    ...extra,
  });

  it('groups bounces into one landing and keeps each landing apart', () => {
    const facts = factsOfFlight(
      record({
        events: [
          { kind: FlightEventKind.takeoff, at: 10 },
          // A touch-and-go: down, rolled 20 s, up again.
          touchdown(100),
          { kind: FlightEventKind.takeoff, at: 120 },
          // Bounced twice, then down for good.
          touchdown(300, { sinkRateFpm: 400 }),
          { kind: FlightEventKind.takeoff, at: 302 },
          touchdown(305),
          { kind: FlightEventKind.takeoff, at: 307 },
          touchdown(310),
        ],
      }),
    );
    expect(facts?.landingDetails).toEqual([
      {
        sinkRateFpm: 50,
        gForce: null,
        crosswindKnots: 12,
        night: true,
        visibilitySm: 2,
        precipitation: 0.6,
        bounces: 0,
        gearUp: false,
      },
      {
        sinkRateFpm: 400,
        gForce: null,
        crosswindKnots: 12,
        night: true,
        visibilitySm: 2,
        precipitation: 0.6,
        bounces: 2,
        gearUp: false,
      },
    ]);
    expect(facts?.groundTemperaturesC).toEqual([-22, -22, -22, -22]);
  });

  it('drops the landings of a flight with time accelerated', () => {
    const facts = factsOfFlight(
      record({
        events: [
          touchdown(100),
          { kind: FlightEventKind.timeAcceleration, at: 50, seconds: 60, rate: 4 },
        ],
      }),
    );
    expect(facts?.landingDetails).toEqual([]);
  });

  it('keeps the failures begun in the air and how the flight ended', () => {
    const facts = factsOfFlight(
      record({
        aircraft: {
          icao: 'BE58',
          tailNumber: '',
          relativePath: 'a.acf',
          maxWeightKg: 2500,
          engines: 2,
        },
        arrival: { latitude: 0, longitude: 0, ident: null, name: null },
        events: [
          { kind: FlightEventKind.failure, at: 5, system: 'electrical', airborne: false },
          { kind: FlightEventKind.failure, at: 100, system: 'engine', engine: 0, airborne: true },
          { kind: FlightEventKind.failure, at: 120, system: 'engine', engine: 1, airborne: true },
        ],
      }),
    );
    expect(facts).toMatchObject({
      failedInAir: ['engine'],
      enginesFailed: 2,
      engines: 2,
      fullStop: true,
      offField: true,
    });
  });
});

describe('factsOfLogbook', () => {
  it('has airports and hours but no real day', () => {
    const facts = factsOfLogbook(
      {
        date: '2026-03-07',
        from: 'ukkk',
        to: 'UKKM',
        landings: 1,
        hours: 0.4,
        tailNumber: '',
        aircraftType: 'C172',
        line: 3,
      },
      12,
    );
    expect(facts).toMatchObject({
      evidence: 'logbook',
      at: '2026-03-07T00:00:00.000Z',
      localDay: null,
      from: 'UKKK',
      to: 'UKKM',
      distanceNm: 12,
      aircraftIcao: null,
    });
  });
});

describe('localDayOf', () => {
  it('takes the day in the time zone, not in UTC', () => {
    expect(localDayOf('2026-12-31T23:30:00.000Z', 'Europe/Kyiv')).toEqual({
      day: '2027-01-01',
      weekday: 5,
    });
  });
});
