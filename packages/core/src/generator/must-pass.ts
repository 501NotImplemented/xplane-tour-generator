/**
 * Points a generated route must fly over (a sight, a landmark, any place):
 * each becomes a waypoint of the leg it costs least to bend through, and
 * that leg is as long as the way through it. The flight check then asks
 * the track to pass within the waypoint's radius (leg-rules.ts).
 */
import { greatCircleDistanceNm, type GeoPoint } from '../geo/great-circle';
import type { TourWaypoint } from '../tour/tour-types';

export interface MustPassPoint {
  /** An airport given by its code: the waypoint keeps it. */
  readonly ident?: string | null;
  readonly name?: string | null;
  readonly latitude: number;
  readonly longitude: number;
  /** Pass within this radius, NM; absent: the usual waypoint radius. */
  readonly radiusNm?: number | null;
}

export const MustPassLimit = {
  /** As many as a leg may carry waypoints (TourLimit.maxWaypoints is per leg). */
  maxPoints: 20,
} as const;

/**
 * How much a next stop helps the route past the places not yet passed:
 * 0 when none is left or the leg to it bends a whole longest leg away
 * from each, 1 when it passes one straight. The walk weighs stops by it.
 */
export function mustPassPull(
  from: GeoPoint,
  to: GeoPoint,
  pending: readonly GeoPoint[],
  legMax: number,
): number {
  let best = 0;
  for (const point of pending) {
    best = Math.max(best, 1 - detourOf(from, point, to) / Math.max(legMax, 1));
  }
  return best;
}

/** The places no leg of the route so far passes within `passedNm` of its course. */
export function pendingPlaces(
  route: readonly GeoPoint[],
  points: readonly GeoPoint[],
  passedNm: number,
): GeoPoint[] {
  return points.filter(
    (point) =>
      !route
        .slice(1)
        .some((to, index) => detourOf(route[index] as GeoPoint, point, to) <= passedNm),
  );
}

export interface MustPassPlan {
  /** Per leg: the points flown through, in the order flown. */
  readonly paths: readonly (readonly GeoPoint[])[];
  readonly waypoints: readonly (readonly TourWaypoint[])[];
  /** Extra miles the bends add to the route. */
  readonly detourNm: number;
}

/** How much longer a leg gets by bending through the point, NM. */
export const detourOf = (from: GeoPoint, point: GeoPoint, to: GeoPoint): number =>
  greatCircleDistanceNm(from, point) +
  greatCircleDistanceNm(point, to) -
  greatCircleDistanceNm(from, to);

const waypointOf = (point: MustPassPoint): TourWaypoint => ({
  ident: point.ident ?? null,
  name: point.name ?? null,
  latitude: point.latitude,
  longitude: point.longitude,
  radiusNm: point.radiusNm ?? null,
});

/**
 * Each point on the leg it bends least (the first such leg on a tie);
 * the points of one leg ordered by their distance from its departure.
 * Undefined for a route of fewer than two airports.
 */
export function planMustPass(
  route: readonly GeoPoint[],
  points: readonly MustPassPoint[],
): MustPassPlan | undefined {
  const legs = route.length - 1;
  if (legs < 1) return undefined;
  const onLeg: MustPassPoint[][] = Array.from({ length: legs }, () => []);
  for (const point of points) {
    let best = 0;
    let bestDetour = Number.POSITIVE_INFINITY;
    for (let leg = 0; leg < legs; leg += 1) {
      const detour = detourOf(route[leg] as GeoPoint, point, route[leg + 1] as GeoPoint);
      if (detour < bestDetour) {
        best = leg;
        bestDetour = detour;
      }
    }
    onLeg[best]?.push(point);
  }
  const ordered = onLeg.map((list, leg) => {
    const from = route[leg] as GeoPoint;
    return [...list].sort(
      (a, b) => greatCircleDistanceNm(from, a) - greatCircleDistanceNm(from, b),
    );
  });
  let detourNm = 0;
  for (const [leg, list] of ordered.entries()) {
    const stops = [route[leg] as GeoPoint, ...list, route[leg + 1] as GeoPoint];
    for (let index = 1; index < stops.length; index += 1) {
      detourNm += greatCircleDistanceNm(stops[index - 1] as GeoPoint, stops[index] as GeoPoint);
    }
    detourNm -= greatCircleDistanceNm(route[leg] as GeoPoint, route[leg + 1] as GeoPoint);
  }
  return {
    paths: ordered.map((list) => list.map(({ latitude, longitude }) => ({ latitude, longitude }))),
    waypoints: ordered.map((list) => list.map(waypointOf)),
    detourNm,
  };
}
