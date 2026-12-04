// Builds telemetry streams for the recorder tests: a flight described as
// phases (parked, taxi, roll, climb, …) becomes 5 Hz samples whose position
// moves with the ground speed, so nothing looks like a teleport by accident.
import { MetersPerNauticalMile } from '../../geo/geo.constants';
import { KnotsPerMeterPerSecond } from '../../units.constants';
import type { FlightSample } from '../flight-types';

export const SampleMs = 200;
const SecondsPerHour = 3600;
const MetersPerDegreeLatitude = 60 * MetersPerNauticalMile;

export interface Phase {
  readonly seconds: number;
  readonly knots: number;
  readonly onGround: boolean;
  readonly altitudeMeters?: number;
  readonly paused?: boolean;
  readonly replay?: boolean;
  readonly rate?: number;
}

export interface TimedSample {
  readonly sample: FlightSample;
  readonly atMs: number;
}

export const Start = { latitude: 50, longitude: 8.6 };
export const T0 = Date.parse('2027-06-15T07:00:00Z');

/** Samples of the phases, flying due north from `from`. */
export function stream(
  phases: readonly Phase[],
  from = Start,
  startMs = T0,
): { samples: TimedSample[]; end: { latitude: number; longitude: number }; endMs: number } {
  const samples: TimedSample[] = [];
  let latitude = from.latitude;
  let atMs = startMs;
  for (const phase of phases) {
    const count = Math.round((phase.seconds * 1000) / SampleMs);
    for (let index = 0; index < count; index += 1) {
      atMs += SampleMs;
      const moving = phase.paused !== true;
      if (moving) {
        const nm = (phase.knots * (phase.rate ?? 1) * SampleMs) / 1000 / SecondsPerHour;
        latitude += (nm * MetersPerNauticalMile) / MetersPerDegreeLatitude;
      }
      samples.push({
        atMs,
        sample: {
          latitude,
          longitude: from.longitude,
          elevationMeters: phase.altitudeMeters ?? 100,
          groundSpeedMetersPerSecond: moving ? phase.knots / KnotsPerMeterPerSecond : 0,
          trueHeadingDegrees: 0,
          indicatedAirspeedKnots: phase.onGround ? 0 : phase.knots,
          onGroundAny: phase.onGround ? 1 : 0,
          paused: phase.paused === true ? 1 : 0,
          simSpeed: phase.rate ?? 1,
          simSpeedActual: phase.rate ?? 1,
          groundSpeedMultiplier: 1,
          inReplay: phase.replay === true ? 1 : 0,
        },
      });
    }
  }
  return { samples, end: { latitude, longitude: from.longitude }, endMs: atMs };
}

export const parked = (seconds: number): Phase => ({ seconds, knots: 0, onGround: true });
export const taxi = (seconds: number, knots = 15): Phase => ({ seconds, knots, onGround: true });
export const fly = (seconds: number, knots = 100): Phase => ({
  seconds,
  knots,
  onGround: false,
  altitudeMeters: 900,
});

/** Parked, taxi, takeoff roll, `airborne` seconds of flight, landing roll, stopped. */
export const circuit = (airborne: number): Phase[] => [
  parked(10),
  taxi(60),
  taxi(20, 60),
  fly(airborne),
  taxi(20, 40),
  parked(10),
];

/** Knots that cover `nm` in `seconds`. */
export const knotsFor = (nm: number, seconds: number): number => (nm * SecondsPerHour) / seconds;
