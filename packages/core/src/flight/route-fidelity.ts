/**
 * Route Fidelity Score (plan, section 10, Phase 10): how closely a recorded
 * flight followed a reference route, as a mark out of 100 with every part
 * shown. The first reference is the tour's planned leg: the departure, the
 * IFR route's points (or the leg's own waypoints), the destination. A part
 * the reference cannot judge is left out, with the reason, never counted
 * as zero. Real aircraft leave the route for weather, ATC and traffic, so
 * the score describes the flight; it does not pass or fail it.
 */
import { MeanEarthRadiusMeters, MetersPerNauticalMile } from '../geo/geo.constants';
import { greatCircleDistanceNm, initialCourseTrue, type GeoPoint } from '../geo/great-circle';
import { TrackPointField } from './flight.constants';
import type { FlightRecord, TrackPoint, TrackSegment } from './flight-types';
import type { Tour } from '../tour/tour-types';

export const FidelityPart = {
  lateral: 'lateral',
  waypoints: 'waypoints',
  cruiseAltitude: 'cruise-altitude',
  airports: 'airports',
  speed: 'speed',
  procedures: 'procedures',
} as const;
export type FidelityPart = (typeof FidelityPart)[keyof typeof FidelityPart];

/** Why a part has no mark. */
export const FidelityLeftOut = {
  /** No speed profile in a planned leg: only a real track has one. */
  noSpeedReference: 'no-speed-reference',
  /** The stored IFR route keeps the SID and STAR names, not their tracks. */
  noProcedureTracks: 'no-procedure-tracks',
  /** No SID or STAR in the reference at all. */
  noProcedures: 'no-procedures',
  /** No points between the airports. */
  noWaypoints: 'no-waypoints',
  /** No planned cruise altitude (a VFR leg). */
  noCruiseAltitude: 'no-cruise-altitude',
  /** The flight was never in the air. */
  notAirborne: 'not-airborne',
} as const;
export type FidelityLeftOut = (typeof FidelityLeftOut)[keyof typeof FidelityLeftOut];

export const FidelityLimit = {
  /** Mean distance off the route with the full mark, and with none, NM. */
  lateralFullNm: 1,
  lateralZeroNm: 10,
  /** A waypoint counts as passed within this distance, NM. */
  waypointPassNm: 2,
  /** Cruise altitude off by this much or less: full mark; this much or more: none, ft. */
  altitudeFullFeet: 500,
  altitudeZeroFeet: 3000,
  /** Further off than this is drawn as off the route, NM. */
  offRouteNm: 5,
  /** Altitudes are grouped in steps of this many feet to find the one held longest. */
  altitudeStepFeet: 500,
} as const;

const FullMark = 100;
const EarthRadiusNm = MeanEarthRadiusMeters / MetersPerNauticalMile;
const HalfTurnDegrees = 180;
const DegreesPerRadian = HalfTurnDegrees / Math.PI;
/** Each airport is half the airports mark. */
const Halves = 2;
const HalfMark = FullMark / Halves;
/** A waypoint with no name, by its position. */
const CoordinateDecimals = 2;

export interface FidelityReference {
  readonly from: GeoPoint & { readonly ident: string };
  readonly to: GeoPoint & { readonly ident: string };
  /** The points between, in order (IFR route points or the leg's waypoints). */
  readonly points: readonly (GeoPoint & { readonly ident: string | null })[];
  /** The planned cruise altitude, ft; null when the leg has none. */
  readonly cruiseFeet: number | null;
  /** SID and STAR names, when the reference has them. */
  readonly procedures: readonly string[];
}

export interface FidelityPartResult {
  readonly part: FidelityPart;
  /** 0–100; null when left out. */
  readonly score: number | null;
  readonly leftOut?: FidelityLeftOut;
  /** Lateral: mean and worst NM. */
  readonly meanNm?: number;
  readonly maxNm?: number;
  /** Waypoints: passed of all, and the idents missed. */
  readonly passed?: number;
  readonly total?: number;
  readonly missed?: readonly string[];
  /** Cruise altitude: flown and planned, ft. */
  readonly flownFeet?: number;
  readonly plannedFeet?: number;
  /** Airports: right departure and arrival. */
  readonly departure?: boolean;
  readonly arrival?: boolean;
}

export interface RouteFidelity {
  /** Mean of the parts with a mark, 0–100; null when none has one. */
  readonly score: number | null;
  readonly parts: readonly FidelityPartResult[];
  /** Stretches further than offRouteNm from the route. */
  readonly offRoute: readonly TrackSegment[];
}

/** 100 at or below `full`, 0 at or above `zero`, in a straight line between. */
function mark(value: number, full: number, zero: number): number {
  if (value <= full) return FullMark;
  if (value >= zero) return 0;
  return Math.round((FullMark * (zero - value)) / (zero - full));
}

/**
 * Distance from a point to a route segment flown as a great circle (as a
 * GPS flies it), NM: off to the side when abeam the segment, else to the
 * nearer end.
 */
function segmentDistanceNm(point: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const toPoint = greatCircleDistanceNm(a, point);
  const length = greatCircleDistanceNm(a, b);
  if (length === 0) return toPoint;
  const angle = (initialCourseTrue(a, point) - initialCourseTrue(a, b)) / DegreesPerRadian;
  // Behind the start of the segment.
  if (Math.cos(angle) < 0) return toPoint;
  const across = Math.asin(Math.sin(toPoint / EarthRadiusNm) * Math.sin(angle));
  const along = Math.acos(Math.cos(toPoint / EarthRadiusNm) / Math.cos(across)) * EarthRadiusNm;
  if (along > length) return greatCircleDistanceNm(b, point);
  return Math.abs(across) * EarthRadiusNm;
}

function routeDistanceNm(point: GeoPoint, route: readonly GeoPoint[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 1; index < route.length; index += 1) {
    best = Math.min(
      best,
      segmentDistanceNm(point, route[index - 1] as GeoPoint, route[index] as GeoPoint),
    );
  }
  return best;
}

const place = (point: TrackPoint): GeoPoint => ({
  latitude: point[TrackPointField.latitude],
  longitude: point[TrackPointField.longitude],
});
const seconds = (point: TrackPoint) => point[TrackPointField.secondsSinceStart];

/** The flight against the reference, part by part. */
export function routeFidelity(
  flight: Pick<FlightRecord, 'track' | 'departure' | 'arrival'>,
  reference: FidelityReference,
): RouteFidelity {
  const route: GeoPoint[] = [reference.from, ...reference.points, reference.to];
  const airborne = flight.track.filter((point) => point[TrackPointField.onGround] === 0);
  const parts: FidelityPartResult[] = [];
  const offRoute: TrackSegment[] = [];

  // Lateral: how far off the route line, in the air.
  if (airborne.length === 0) {
    parts.push({ part: FidelityPart.lateral, score: null, leftOut: FidelityLeftOut.notAirborne });
  } else {
    const distances = airborne.map((point) => routeDistanceNm(place(point), route));
    const meanNm = distances.reduce((sum, value) => sum + value, 0) / distances.length;
    const maxNm = Math.max(...distances);
    parts.push({
      part: FidelityPart.lateral,
      score: mark(meanNm, FidelityLimit.lateralFullNm, FidelityLimit.lateralZeroNm),
      meanNm,
      maxNm,
    });
    let start: number | undefined;
    airborne.forEach((point, index) => {
      const off = (distances[index] ?? 0) > FidelityLimit.offRouteNm;
      if (off && start === undefined) start = seconds(point);
      const next = airborne[index + 1];
      if (start !== undefined && (!off || next === undefined)) {
        offRoute.push({ fromSeconds: start, toSeconds: seconds(point) });
        start = undefined;
      }
    });
  }

  // Waypoints: each point between the airports passed close by.
  if (reference.points.length === 0) {
    parts.push({ part: FidelityPart.waypoints, score: null, leftOut: FidelityLeftOut.noWaypoints });
  } else {
    const missed = reference.points.filter(
      (waypoint) =>
        !flight.track.some(
          (point) => greatCircleDistanceNm(place(point), waypoint) <= FidelityLimit.waypointPassNm,
        ),
    );
    const total = reference.points.length;
    const passed = total - missed.length;
    parts.push({
      part: FidelityPart.waypoints,
      score: Math.round((FullMark * passed) / total),
      passed,
      total,
      missed: missed.map(
        (waypoint) =>
          waypoint.ident ??
          `${waypoint.latitude.toFixed(CoordinateDecimals)} ${waypoint.longitude.toFixed(CoordinateDecimals)}`,
      ),
    });
  }

  // Cruise altitude: the one held longest against the planned one.
  if (reference.cruiseFeet === null) {
    parts.push({
      part: FidelityPart.cruiseAltitude,
      score: null,
      leftOut: FidelityLeftOut.noCruiseAltitude,
    });
  } else if (airborne.length === 0) {
    parts.push({
      part: FidelityPart.cruiseAltitude,
      score: null,
      leftOut: FidelityLeftOut.notAirborne,
    });
  } else {
    const step = FidelityLimit.altitudeStepFeet;
    const counts = new Map<number, number>();
    for (const point of airborne) {
      const level = Math.round(point[TrackPointField.altitudeFeet] / step) * step;
      counts.set(level, (counts.get(level) ?? 0) + 1);
    }
    const [flownFeet] = [...counts.entries()].reduce((best, entry) =>
      entry[1] > best[1] || (entry[1] === best[1] && entry[0] > best[0]) ? entry : best,
    );
    parts.push({
      part: FidelityPart.cruiseAltitude,
      score: mark(
        Math.abs(flownFeet - reference.cruiseFeet),
        FidelityLimit.altitudeFullFeet,
        FidelityLimit.altitudeZeroFeet,
      ),
      flownFeet,
      plannedFeet: reference.cruiseFeet,
    });
  }

  // Airports: left from the right one, landed at the right one.
  const departure = flight.departure.ident === reference.from.ident;
  const arrival = flight.arrival?.ident === reference.to.ident;
  parts.push({
    part: FidelityPart.airports,
    score: (departure ? HalfMark : 0) + (arrival ? HalfMark : 0),
    departure,
    arrival,
  });

  parts.push({ part: FidelityPart.speed, score: null, leftOut: FidelityLeftOut.noSpeedReference });
  parts.push({
    part: FidelityPart.procedures,
    score: null,
    leftOut:
      reference.procedures.length === 0
        ? FidelityLeftOut.noProcedures
        : FidelityLeftOut.noProcedureTracks,
  });

  const marked = parts.flatMap((part) => (part.score === null ? [] : [part.score]));
  return {
    score:
      marked.length === 0
        ? null
        : Math.round(marked.reduce((sum, value) => sum + value, 0) / marked.length),
    parts,
    offRoute,
  };
}

/**
 * A tour leg as the reference: its airports, its IFR route's points (or its
 * own waypoints), the IFR cruise altitude and SID and STAR names.
 */
export function legReference(
  tour: Pick<Tour, 'stops' | 'legs'>,
  legIndex: number,
): FidelityReference | undefined {
  const leg = tour.legs[legIndex];
  if (leg === undefined) return undefined;
  const stop = (ident: string) => tour.stops.find((entry) => entry.ident === ident);
  const from = stop(leg.from);
  const to = stop(leg.to);
  if (from === undefined || to === undefined) return undefined;
  const ifr = leg.ifr;
  return {
    from: { ident: from.ident, latitude: from.latitude, longitude: from.longitude },
    to: { ident: to.ident, latitude: to.latitude, longitude: to.longitude },
    points:
      ifr === undefined
        ? leg.waypoints.map(({ ident, latitude, longitude }) => ({ ident, latitude, longitude }))
        : ifr.points.map(({ ident, latitude, longitude }) => ({ ident, latitude, longitude })),
    cruiseFeet: ifr?.cruiseFeet ?? null,
    procedures: [ifr?.sid?.name, ifr?.star?.name].filter((name) => name !== undefined),
  };
}
