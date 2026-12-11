import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import { FlightEndReason, FlightEventKind, RecorderState } from '../flight.constants';
import { FlightRecorder } from '../flight-recorder';
import type { FlightRecord } from '../flight-types';
import {
  Start,
  T0,
  circuit,
  fly,
  parked,
  stream,
  taxi,
  type Phase,
  type TimedSample,
} from './flight-stream';

let ids = 0;
const recorder = () =>
  new FlightRecorder({ newId: () => `flight-${++ids}`, application: 'test 0.0.0' });

/** Feeds the samples; returns every finished flight. */
function feed(target: FlightRecorder, samples: readonly TimedSample[]): FlightRecord[] {
  return samples.flatMap(({ sample, atMs }) => target.feed(sample, atMs) ?? []);
}

const present = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing');
  return value;
};

describe('FlightRecorder', () => {
  it('records a flight from taxi to full stop', () => {
    const target = recorder();
    const { samples, end } = stream(circuit(600));
    const flights = feed(target, samples);
    expect(flights).toHaveLength(1);
    const flight = present(flights[0]);
    expect(flight).toMatchObject({
      endReason: FlightEndReason.fullStop,
      startedAirborne: false,
      takeoffs: 1,
      touchdowns: 1,
      maxAltitudeFeet: 2953,
    });
    expect(flight.airborneSeconds).toBeGreaterThanOrEqual(598);
    expect(flight.airborneSeconds).toBeLessThanOrEqual(604);
    expect(greatCircleDistanceNm(flight.departure, Start)).toBeLessThan(0.05);
    expect(greatCircleDistanceNm(present(flight.arrival ?? undefined), end)).toBeLessThan(0.01);
    // 600 s at 100 kt plus taxi and rolls, about 17.5 NM.
    expect(flight.distanceNm).toBeCloseTo(17.5, 0);
    expect(flight.events.map((event) => event.kind)).toEqual([
      FlightEventKind.takeoff,
      FlightEventKind.touchdown,
    ]);
    // One point a second, and the tuples' fields in order.
    expect(flight.track.length).toBeGreaterThan(690);
    expect(flight.track.length).toBeLessThan(720);
    const [, latitude, longitude] = present(flight.track[0]);
    expect(greatCircleDistanceNm({ latitude, longitude }, Start)).toBeLessThan(0.05);
    expect(target.state).toBe(RecorderState.idle);
  });

  it('gives the flight so far without changing it', () => {
    const target = recorder();
    expect(target.snapshot(0)).toBeNull();
    const { samples } = stream(circuit(600));
    const half = samples.slice(0, Math.floor(samples.length / 2));
    feed(target, half);
    const last = present(half.at(-1));
    const before = target.state;
    const now = present(target.snapshot(last.atMs) ?? undefined);
    expect(now).toMatchObject({ id: 'live', takeoffs: 1, touchdowns: 0, arrival: null });
    expect(now.track.length).toBeGreaterThan(0);
    expect(target.state).toBe(before);
    // Recording goes on and ends as before, with its own id.
    const flights = feed(target, samples.slice(half.length));
    expect(flights).toHaveLength(1);
    expect(present(flights[0]).id).not.toBe('live');
    expect(present(flights[0]).track.length).toBeGreaterThan(now.track.length);
  });

  it('keeps recording through a touch-and-go', () => {
    const target = recorder();
    const goAround: Phase[] = [
      parked(5),
      taxi(30),
      taxi(15, 60),
      fly(120),
      taxi(5, 60),
      fly(120),
      taxi(20, 40),
      parked(10),
    ];
    const flights = feed(target, stream(goAround).samples);
    expect(flights).toHaveLength(1);
    expect(flights[0]).toMatchObject({ takeoffs: 2, touchdowns: 2 });
    // Each touchdown keeps its place, for the touch-and-go rule.
    const touchdowns = (flights[0]?.events ?? []).filter(
      (event) => event.kind === FlightEventKind.touchdown,
    );
    expect(touchdowns).toHaveLength(2);
    for (const event of touchdowns) {
      expect(event.latitude).toEqual(expect.any(Number));
      expect(event.longitude).toEqual(expect.any(Number));
    }
  });

  it('drops a taxi that never takes off', () => {
    const target = recorder();
    const { samples, endMs } = stream([parked(5), taxi(60), parked(601)]);
    expect(feed(target, samples)).toEqual([]);
    expect(target.state).toBe(RecorderState.idle);

    const again = recorder();
    feed(again, stream([taxi(30)]).samples);
    expect(again.state).toBe(RecorderState.taxiOut);
    expect(again.end(FlightEndReason.disconnected, endMs)).toBeUndefined();
  });

  it('notes a teleport, also one made while paused', () => {
    const target = recorder();
    const before = stream([parked(5), taxi(30), taxi(15, 60), fly(60)]);
    const after = stream([fly(60)], { latitude: Start.latitude + 1, longitude: 8.6 }, before.endMs);
    const paused = stream(
      [{ seconds: 20, knots: 0, onGround: false, paused: true }],
      after.end,
      after.endMs,
    );
    const moved = stream(
      [fly(60), taxi(20, 40), parked(10)],
      { latitude: after.end.latitude + 0.5, longitude: 8.6 },
      paused.endMs,
    );
    const [flight] = feed(target, [
      ...before.samples,
      ...after.samples,
      ...paused.samples,
      ...moved.samples,
    ]);
    const teleports = present(flight).events.filter((e) => e.kind === FlightEventKind.teleport);
    expect(teleports.map((event) => Math.round(event.distanceNm ?? 0))).toEqual([58, 30]);
    // The jumps are not flown distance.
    expect(present(flight).distanceNm).toBeLessThan(15);
    expect(present(flight).events.find((e) => e.kind === FlightEventKind.pause)).toMatchObject({
      seconds: 20,
    });
  });

  it('notes time acceleration and replay; replayed samples are not recorded', () => {
    const target = recorder();
    const { samples } = stream([
      parked(5),
      taxi(30),
      taxi(15, 60),
      fly(60),
      { ...fly(30), rate: 4 },
      { ...fly(10), replay: true },
      fly(60),
      taxi(20, 40),
      parked(10),
    ]);
    const [flight] = feed(target, samples);
    const kinds = present(flight).events.map((event) => event.kind);
    expect(kinds).toContain(FlightEventKind.timeAcceleration);
    expect(kinds).toContain(FlightEventKind.replay);
    expect(kinds).not.toContain(FlightEventKind.teleport);
    expect(
      present(flight).events.find((e) => e.kind === FlightEventKind.timeAcceleration),
    ).toMatchObject({ rate: 4, seconds: 30 });
  });

  it('starts a flight seen first in the air, and ends it in a crash', () => {
    const target = recorder();
    const { samples, endMs } = stream([fly(30)]);
    feed(target, samples);
    expect(target.current()).toMatchObject({ departure: null });
    const flight = target.end(FlightEndReason.crashed, endMs);
    expect(flight).toMatchObject({
      startedAirborne: true,
      endReason: FlightEndReason.crashed,
      arrival: null,
    });
    expect(Date.parse(present(flight).startedAt)).toBe(T0 + 200);
  });

  it('notes the landing: sink rate from the variometer, G, wind, sun, weather, gear', () => {
    const target = recorder();
    target.setAircraft({
      icao: 'PA46',
      tailNumber: 'N1',
      relativePath: 'a.acf',
      maxWeightKg: 1900,
      engines: 1,
      retractableGear: true,
    });
    const { samples } = stream(circuit(600));
    const weather = {
      verticalSpeedFeetPerMinute: -120,
      verticalG: 1.3,
      sunPitchDegrees: -10,
      // From the right, at right angles to the heading (the stream heads 0°).
      windDirectionDegrees: 90,
      windSpeedMetersPerSecond: 10,
      temperatureCelsius: -25,
      visibilityStatuteMiles: 1.5,
      precipitationRatio: 0.5,
      gearHandleDown: 1,
    };
    const flights = feed(
      target,
      samples.map(({ sample, atMs }) => ({ sample: { ...sample, ...weather }, atMs })),
    );
    const touchdown = present(
      present(flights[0]).events.find((event) => event.kind === FlightEventKind.touchdown),
    );
    expect(touchdown).toMatchObject({
      sinkRateFpm: 120,
      gForce: 1.3,
      sunPitchDegrees: -10,
      temperatureC: -25,
      visibilitySm: 1.5,
      precipitation: 0.5,
      gearDown: true,
    });
    // 10 m/s ≈ 19.4 kt, all of it across.
    expect(touchdown.crosswindKnots).toBeCloseTo(19.4, 0);
    expect(touchdown.headwindKnots).toBeCloseTo(0, 0);
    const takeoff = present(flights[0]).events.find((e) => e.kind === FlightEventKind.takeoff);
    expect(takeoff).toMatchObject({ sunPitchDegrees: -10, temperatureC: -25 });
  });

  it('notes each failure once, and whether it began in the air', () => {
    const target = recorder();
    const { samples } = stream(circuit(600));
    const middle = Math.floor(samples.length / 2);
    const flights = feed(
      target,
      samples.map(({ sample, atMs }, index) => ({
        sample: { ...sample, ...(index >= middle ? { failEngine0: 6, failVacuum: 6 } : {}) },
        atMs,
      })),
    );
    const failures = present(flights[0]).events.filter(
      (event) => event.kind === FlightEventKind.failure,
    );
    expect(failures).toEqual([
      expect.objectContaining({ system: 'engine', engine: 0, airborne: true }),
      expect.objectContaining({ system: 'instruments', airborne: true }),
    ]);
    expect(failures[1]?.engine).toBeUndefined();
  });
});
