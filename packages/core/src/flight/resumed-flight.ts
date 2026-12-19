/**
 * A flight continued from a saved situation. X-Plane saves the flight
 * (.sit), is closed or flies something else, and later loads it again: the
 * recorder sees two flights, one that never landed and one that began in
 * the air. They are one flight when the second begins where the first one
 * was: near a point of its track, at its altitude and heading, in the same
 * aircraft.
 *
 * The situation may be older than the end of the first recording (saved,
 * then flown on): what was flown after that point never happened for the
 * simulator, so it is dropped. The time between the two is not flight time.
 *
 * A crash is not undone by loading a situation from before it.
 */
import { greatCircleDistanceNm } from '../geo/great-circle';
import {
  FlightEndReason,
  FlightEventKind,
  RecorderLimit,
  ResumeLimit,
  TrackPointField,
  TrackPrecision,
} from './flight.constants';
import type { FlightEvent, FlightRecord, TrackPoint } from './flight-types';

const InAir = 0;
const DegreesPerTurn = 360;
const DegreesPerHalfTurn = 180;

const round = (value: number, decimals: number): number => Number(value.toFixed(decimals));
const secondsOf = (point: TrackPoint): number => point[TrackPointField.secondsSinceStart];
const isAirborne = (point: TrackPoint): boolean => point[TrackPointField.onGround] === InAir;
const positionOf = (point: TrackPoint) => ({
  latitude: point[TrackPointField.latitude],
  longitude: point[TrackPointField.longitude],
});

function headingDifference(a: number, b: number): number {
  const turn = Math.abs(a - b) % DegreesPerTurn;
  return turn > DegreesPerHalfTurn ? DegreesPerTurn - turn : turn;
}

/** Whether a recording stopped without the flight being over: it may be continued. */
export function isInterrupted(
  flight: Pick<FlightRecord, 'endReason' | 'startedAirborne'>,
): boolean {
  return (
    !flight.startedAirborne &&
    (flight.endReason === FlightEndReason.aborted ||
      flight.endReason === FlightEndReason.disconnected)
  );
}

function sameAircraft(earlier: FlightRecord, later: FlightRecord): boolean {
  const a = earlier.aircraft;
  const b = later.aircraft;
  // Not told by the plugin: the place, altitude and heading decide.
  if (a === null || b === null) return true;
  return a.relativePath.toLowerCase() === b.relativePath.toLowerCase();
}

/** The point of the track where the later flight goes on: the closest one that fits. */
function resumeIndex(track: readonly TrackPoint[], start: TrackPoint): number | undefined {
  let best: number | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  track.forEach((point, index) => {
    if (!isAirborne(point)) return;
    const feet = Math.abs(
      point[TrackPointField.altitudeFeet] - start[TrackPointField.altitudeFeet],
    );
    if (feet > ResumeLimit.altitudeFeet) return;
    const turn = headingDifference(
      point[TrackPointField.headingTrue],
      start[TrackPointField.headingTrue],
    );
    if (turn > ResumeLimit.headingDegrees) return;
    const nm = greatCircleDistanceNm(positionOf(point), positionOf(start));
    if (nm > ResumeLimit.distanceNm) return;
    const score = nm / ResumeLimit.distanceNm + feet / ResumeLimit.altitudeFeet;
    if (score > bestScore) return;
    best = index;
    bestScore = score;
  });
  return best;
}

/** Distance and time in the air along the track after a point: what the situation undid. */
function flownAfter(flight: FlightRecord, index: number): { nm: number; seconds: number } {
  let nm = 0;
  let seconds = 0;
  for (let next = index + 1; next < flight.track.length; next += 1) {
    const from = flight.track[next - 1] as TrackPoint;
    const to = flight.track[next] as TrackPoint;
    nm += greatCircleDistanceNm(positionOf(from), positionOf(to));
    if (isAirborne(from)) seconds += secondsOf(to) - secondsOf(from);
  }
  const cut = secondsOf(flight.track[index] as TrackPoint);
  for (const event of flight.events) {
    const still = event.kind === FlightEventKind.pause || event.kind === FlightEventKind.replay;
    if (still && event.at > cut) seconds -= event.seconds ?? 0;
  }
  return { nm, seconds: Math.max(0, seconds) };
}

/**
 * The two recordings as one flight, when `later` continues `earlier` from a
 * saved situation; undefined when it does not. The flight keeps the
 * identity, the start and the departure of `earlier`, and the end of
 * `later`; it is not validated yet.
 */
export function joinResumedFlight(
  earlier: FlightRecord,
  later: FlightRecord,
): FlightRecord | undefined {
  const start = later.track[0];
  if (start === undefined || !later.startedAirborne || !isInterrupted(earlier)) return undefined;
  if (Date.parse(later.startedAt) < Date.parse(earlier.endedAt)) return undefined;
  if (!sameAircraft(earlier, later)) return undefined;
  const index = resumeIndex(earlier.track, start);
  if (index === undefined) return undefined;

  const point = earlier.track[index] as TrackPoint;
  const cut = secondsOf(point);
  const kept = earlier.track.slice(0, index + 1);
  if (kept.length + later.track.length > RecorderLimit.maxTrackPoints) return undefined;
  const undone = flownAfter(earlier, index);
  const offset = cut + RecorderLimit.trackIntervalSeconds;
  const shifted = (seconds: number): number => round(seconds + offset, TrackPrecision.seconds);

  const before = earlier.events
    .filter((event) => event.at <= cut)
    .map((event): FlightEvent =>
      event.seconds === undefined
        ? event
        : { ...event, seconds: round(Math.min(event.seconds, cut - event.at), 1) },
    );
  const count = (kind: FlightEventKind): number =>
    before.filter((event) => event.kind === kind).length;
  const resumed: FlightEvent = {
    kind: FlightEventKind.resumed,
    at: shifted(0),
    ...positionOf(start),
  };
  return {
    ...later,
    id: earlier.id,
    startedAt: earlier.startedAt,
    startedAirborne: false,
    aircraft: earlier.aircraft ?? later.aircraft,
    departure: earlier.departure,
    takeoffs: count(FlightEventKind.takeoff) + later.takeoffs,
    touchdowns: count(FlightEventKind.touchdown) + later.touchdowns,
    airborneSeconds: Math.max(
      0,
      Math.round(earlier.airborneSeconds - undone.seconds + later.airborneSeconds),
    ),
    distanceNm: round(
      Math.max(0, earlier.distanceNm - undone.nm) +
        greatCircleDistanceNm(positionOf(point), positionOf(start)) +
        later.distanceNm,
      1,
    ),
    maxAltitudeFeet: kept.reduce(
      (highest, entry) => Math.max(highest, entry[TrackPointField.altitudeFeet]),
      later.maxAltitudeFeet,
    ),
    events: [
      ...before,
      resumed,
      ...later.events.map((event): FlightEvent => ({ ...event, at: shifted(event.at) })),
    ],
    track: [
      ...kept,
      ...later.track.map((entry): TrackPoint => {
        const [seconds, ...rest] = entry;
        return [shifted(seconds), ...rest];
      }),
    ],
    validation: null,
  };
}
