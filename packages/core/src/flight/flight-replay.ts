/**
 * Route Replay (plan, section 10, Phase 10): where a recorded flight was at
 * any second of it, between the stored points, and where its track has no
 * data. A gap is shown as a gap: the replay never fills it in.
 */
import { TrackPointField } from './flight.constants';
import type { TrackPoint } from './flight-types';

/** Points further apart than this (seconds) leave a gap: the recorder stores one a second. */
export const ReplayGapSeconds = 10;

const FullCircle = 360;
const HalfCircle = 180;

export interface ReplayPoint {
  readonly seconds: number;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeFeet: number;
  readonly groundSpeedKnots: number;
  readonly headingTrue: number;
  /** Null in flights recorded before Phase 3. */
  readonly indicatedAirspeedKnots: number | null;
  readonly onGround: boolean;
  /** Inside a gap: the position is the last one recorded, not a guess. */
  readonly gap: boolean;
}

export interface TrackGap {
  readonly fromSeconds: number;
  readonly toSeconds: number;
}

const at = (point: TrackPoint) => point[TrackPointField.secondsSinceStart];

/** Seconds from the first point to the last. */
export function replayDuration(track: readonly TrackPoint[]): number {
  const first = track[0];
  const last = track.at(-1);
  return first === undefined || last === undefined ? 0 : at(last) - at(first);
}

/** The stretches between points further apart than `gapSeconds`. */
export function trackGaps(
  track: readonly TrackPoint[],
  gapSeconds: number = ReplayGapSeconds,
): TrackGap[] {
  const gaps: TrackGap[] = [];
  for (let index = 1; index < track.length; index += 1) {
    const before = track[index - 1];
    const after = track[index];
    if (before === undefined || after === undefined) continue;
    if (at(after) - at(before) > gapSeconds) {
      gaps.push({ fromSeconds: at(before), toSeconds: at(after) });
    }
  }
  return gaps;
}

/** The angle from `from` to `to` the short way round, in -180 … 180. */
function turn(from: number, to: number): number {
  return ((((to - from + HalfCircle) % FullCircle) + FullCircle) % FullCircle) - HalfCircle;
}

function state(point: TrackPoint, gap: boolean, seconds = at(point)): ReplayPoint {
  return {
    seconds,
    latitude: point[TrackPointField.latitude],
    longitude: point[TrackPointField.longitude],
    altitudeFeet: point[TrackPointField.altitudeFeet],
    groundSpeedKnots: point[TrackPointField.groundSpeedKnots],
    headingTrue: point[TrackPointField.headingTrue],
    indicatedAirspeedKnots: point[TrackPointField.indicatedAirspeedKnots] ?? null,
    onGround: point[TrackPointField.onGround] === 1,
    gap,
  };
}

/**
 * The flight at `seconds` since it started: between two points close
 * together, each value in proportion (heading the short way round,
 * longitude across the date line); inside a gap, the last point recorded.
 */
export function replayAt(
  track: readonly TrackPoint[],
  seconds: number,
  gapSeconds: number = ReplayGapSeconds,
): ReplayPoint | undefined {
  const first = track[0];
  const last = track.at(-1);
  if (first === undefined || last === undefined) return undefined;
  if (seconds <= at(first)) return state(first, false);
  if (seconds >= at(last)) return state(last, false);
  // The last point at or before `seconds`.
  let low = 0;
  let high = track.length - 1;
  while (high - low > 1) {
    // Halfway, rounded down.
    const middle = (low + high) >>> 1;
    if (at(track[middle] as TrackPoint) <= seconds) low = middle;
    else high = middle;
  }
  const before = track[low] as TrackPoint;
  const after = track[high] as TrackPoint;
  const span = at(after) - at(before);
  if (span > gapSeconds) return state(before, true, seconds);
  const share = span === 0 ? 0 : (seconds - at(before)) / span;
  const mix = (field: number) =>
    (before[field] as number) + ((after[field] as number) - (before[field] as number)) * share;
  const longitude =
    before[TrackPointField.longitude] +
    turn(before[TrackPointField.longitude], after[TrackPointField.longitude]) * share;
  const heading =
    before[TrackPointField.headingTrue] +
    turn(before[TrackPointField.headingTrue], after[TrackPointField.headingTrue]) * share;
  const before7 = before[TrackPointField.indicatedAirspeedKnots];
  const after7 = after[TrackPointField.indicatedAirspeedKnots];
  return {
    seconds,
    latitude: mix(TrackPointField.latitude),
    longitude: turn(0, longitude),
    altitudeFeet: mix(TrackPointField.altitudeFeet),
    groundSpeedKnots: mix(TrackPointField.groundSpeedKnots),
    headingTrue: (heading + FullCircle) % FullCircle,
    indicatedAirspeedKnots:
      before7 === undefined || after7 === undefined ? null : before7 + (after7 - before7) * share,
    onGround: before[TrackPointField.onGround] === 1 && after[TrackPointField.onGround] === 1,
    gap: false,
  };
}
