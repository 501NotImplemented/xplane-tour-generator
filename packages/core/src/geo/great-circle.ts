/**
 * Great-circle geometry on a spherical Earth.
 *
 * A sphere with the mean radius is within about 0.5 % of the WGS-84
 * ellipsoid: well inside what tour planning needs (leg lengths, search
 * radii, runway lengths). Courses and magnetic variation come with the
 * generator (M3).
 */
import { MeanEarthDiameterMeters, MetersPerNauticalMile } from './geo.constants';

export interface GeoPoint {
  readonly latitude: number;
  readonly longitude: number;
}

const DegreesPerHalfTurn = 180;
const FullTurnDegrees = 360;
const toRadians = (degrees: number): number => (degrees * Math.PI) / DegreesPerHalfTurn;
const Half = 0.5;

/** Haversine distance between two points, in meters. */
export function greatCircleDistanceMeters(from: GeoPoint, to: GeoPoint): number {
  const phi1 = toRadians(from.latitude);
  const phi2 = toRadians(to.latitude);
  const dPhi = phi2 - phi1;
  const dLambda = toRadians(to.longitude - from.longitude);
  const sinHalfPhi = Math.sin(dPhi * Half);
  const sinHalfLambda = Math.sin(dLambda * Half);
  const a =
    sinHalfPhi * sinHalfPhi + Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;
  return MeanEarthDiameterMeters * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Great-circle distance in nautical miles. */
export function greatCircleDistanceNm(from: GeoPoint, to: GeoPoint): number {
  return greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
}

/** Initial true course from one point to another, 0–360 degrees. */
export function initialCourseTrue(from: GeoPoint, to: GeoPoint): number {
  const phi1 = toRadians(from.latitude);
  const phi2 = toRadians(to.latitude);
  const dLambda = toRadians(to.longitude - from.longitude);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const degrees = (Math.atan2(y, x) * DegreesPerHalfTurn) / Math.PI;
  return (degrees + FullTurnDegrees) % FullTurnDegrees;
}

/**
 * The plain mean of the points: good for the reference point of one
 * airfield (a few kilometers across), not for points far apart or across
 * the antimeridian.
 */
export function centroid(points: readonly GeoPoint[]): GeoPoint | undefined {
  if (points.length === 0) return undefined;
  let latitude = 0;
  let longitude = 0;
  for (const point of points) {
    latitude += point.latitude;
    longitude += point.longitude;
  }
  return { latitude: latitude / points.length, longitude: longitude / points.length };
}
