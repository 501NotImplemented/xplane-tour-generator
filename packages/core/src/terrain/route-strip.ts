/**
 * The ground under a leg (plan, section 22, ideas from AiROGUIDE, item 8):
 * where to sample it along the great circle from → to, and the strip the
 * heights make, with its highest point.
 */
import type { GeoPoint } from '../geo/great-circle';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { intermediatePoint } from '../sights/leg-sights';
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
}

export interface StripPoint extends GeoPoint {
  readonly alongNm: number;
}

const OneDecimal = 10;
const round1 = (value: number) => Math.round(value * OneDecimal) / OneDecimal;

/** Where to sample the ground; none for a leg too long for a strip. */
export function stripPoints(from: GeoPoint, to: GeoPoint): StripPoint[] {
  const distanceNm = greatCircleDistanceNm(from, to);
  if (distanceNm > RouteStripLimit.maxLegNm) return [];
  const count = Math.min(
    RouteStripLimit.maxSamples,
    Math.max(RouteStripLimit.minSamples, Math.ceil(distanceNm / RouteStripLimit.minSpacingNm) + 1),
  );
  return Array.from({ length: count }, (_, index) => {
    const fraction = index / (count - 1);
    return { ...intermediatePoint(from, to, fraction), alongNm: round1(distanceNm * fraction) };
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
