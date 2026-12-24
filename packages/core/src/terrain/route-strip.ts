/**
 * The ground under a leg (plan, section 22, ideas from AiROGUIDE, item 8):
 * where to sample it along the leg's way (from → waypoints → to, each
 * stretch a great circle), and the strip the heights make, with its
 * highest point.
 */
import type { GeoPoint } from '../geo/great-circle';
import { greatCircleDistanceNm } from '../geo/great-circle';
import type { IfrRoute } from '../navdata/navdata-types';
import { coursePosition, intermediatePoint } from '../sights/leg-sights';
import { metersToFeet } from '../units.constants';
import { RouteStripLimit } from './terrain.constants';

export interface StripSample {
  readonly alongNm: number;
  readonly elevationFeet: number;
}

export interface RouteStrip {
  readonly distanceNm: number;
  /** From the departure to the destination. */
  readonly samples: readonly StripSample[];
  /** The highest ground under the leg. */
  readonly highest: StripSample;
  /** The way sampled, for a leg with waypoints; absent: straight from → to. */
  readonly path?: readonly GeoPoint[];
}

export interface StripPoint extends GeoPoint {
  readonly alongNm: number;
}

const OneDecimal = 10;
const round1 = (value: number) => Math.round(value * OneDecimal) / OneDecimal;

/** The points a leg passes between its airports: its IFR route's, else its waypoints. */
export function legVia(leg: {
  readonly waypoints?: readonly GeoPoint[];
  readonly ifr?: Pick<IfrRoute, 'points'>;
}): GeoPoint[] {
  return (leg.ifr?.points ?? leg.waypoints ?? []).map(({ latitude, longitude }) => ({
    latitude,
    longitude,
  }));
}

const RoundUpFeet = 100;

/** The lowest altitude that clears the ground, rounded up to a hundred feet. */
export const groundClearingFeet = (highestFeet: number): number =>
  Math.ceil((highestFeet + RouteStripLimit.clearanceFeet) / RoundUpFeet) * RoundUpFeet;

/** Each stretch of a way, with how far along it starts. */
function stretches(path: readonly GeoPoint[]) {
  let startNm = 0;
  return path.slice(1).map((to, index) => {
    const from = path[index] as GeoPoint;
    const stretch = { from, to, startNm, lengthNm: greatCircleDistanceNm(from, to) };
    startNm += stretch.lengthNm;
    return stretch;
  });
}

/** Where a point lies against a way: beside its nearest stretch. */
export function pathPosition(
  path: readonly GeoPoint[],
  point: GeoPoint,
): { readonly alongNm: number; readonly offNm: number } | undefined {
  let nearest: { alongNm: number; offNm: number } | undefined;
  for (const { from, to, startNm, lengthNm } of stretches(path)) {
    const { alongNm, crossNm } = coursePosition(from, to, point);
    const beside = lengthNm > 0 && alongNm >= 0 && alongNm <= lengthNm;
    const offNm = beside
      ? Math.abs(crossNm)
      : Math.min(greatCircleDistanceNm(from, point), greatCircleDistanceNm(to, point));
    if (nearest === undefined || offNm < nearest.offNm)
      nearest = {
        alongNm: startNm + (lengthNm > 0 ? Math.min(lengthNm, Math.max(0, alongNm)) : 0),
        offNm,
      };
  }
  return nearest;
}

/** Where to sample the ground; none for a leg too long for a strip. */
export function stripPoints(
  from: GeoPoint,
  to: GeoPoint,
  via: readonly GeoPoint[] = [],
): StripPoint[] {
  const parts = stretches([from, ...via, to]);
  const distanceNm = parts.reduce((sum, part) => sum + part.lengthNm, 0);
  if (distanceNm > RouteStripLimit.maxLegNm) return [];
  const count = Math.min(
    RouteStripLimit.maxSamples,
    Math.max(RouteStripLimit.minSamples, Math.ceil(distanceNm / RouteStripLimit.minSpacingNm) + 1),
  );
  return Array.from({ length: count }, (_, index) => {
    const alongNm = (distanceNm * index) / (count - 1);
    const part =
      parts.find(({ startNm, lengthNm }) => alongNm <= startNm + lengthNm) ??
      (parts.at(-1) as (typeof parts)[number]);
    const fraction = part.lengthNm > 0 ? Math.min(1, (alongNm - part.startNm) / part.lengthNm) : 0;
    return { ...intermediatePoint(part.from, part.to, fraction), alongNm: round1(alongNm) };
  });
}

/** The strip from the sampled points and the heights found for them, meters. */
export function routeStrip(
  points: readonly StripPoint[],
  elevationsMeters: readonly number[],
): RouteStrip | undefined {
  const last = points.at(-1);
  if (last === undefined || elevationsMeters.length !== points.length) return undefined;
  const samples = points.map((point, index): StripSample => ({
    alongNm: point.alongNm,
    elevationFeet: Math.round(metersToFeet(Math.max(0, elevationsMeters[index] ?? 0))),
  }));
  const highest = samples.reduce((top, sample) =>
    sample.elevationFeet > top.elevationFeet ? sample : top,
  );
  return { distanceNm: last.alongNm, samples, highest };
}

/** The strip on the companion: where the aircraft is on it and the highest ground still ahead. */
export interface CompanionStrip extends RouteStrip {
  /** Null when the aircraft is not over the leg. */
  readonly aircraft: { readonly alongNm: number; readonly altitudeFeet: number } | null;
  /** The highest ground from the aircraft on; null when it is past the end or off the leg. */
  readonly highestAhead: StripSample | null;
}

export function companionStrip(
  strip: RouteStrip,
  aircraft: { readonly alongNm: number; readonly altitudeFeet: number } | null,
): CompanionStrip {
  const onLeg =
    aircraft !== null && aircraft.alongNm >= 0 && aircraft.alongNm <= strip.distanceNm
      ? { alongNm: round1(aircraft.alongNm), altitudeFeet: Math.round(aircraft.altitudeFeet) }
      : null;
  const ahead =
    onLeg === null ? [] : strip.samples.filter((sample) => sample.alongNm >= onLeg.alongNm);
  const highestAhead =
    ahead.length === 0
      ? null
      : ahead.reduce((top, sample) => (sample.elevationFeet > top.elevationFeet ? sample : top));
  return { ...strip, aircraft: onLeg, highestAhead };
}
