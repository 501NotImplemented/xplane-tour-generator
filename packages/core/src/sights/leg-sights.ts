/**
 * What a leg passes: sights (castles, lakes, mountains) near the course
 * line, from Wikidata, and the VFR reporting points around its airports,
 * from openAIP. Every one comes from a source with a link; nothing is
 * guessed. This module holds the types and the geometry, free of any
 * network access.
 */
import { MeanEarthRadiusMeters, MetersPerNauticalMile } from '../geo/geo.constants';
import { greatCircleDistanceMeters, initialCourseTrue, type GeoPoint } from '../geo/great-circle';
import {
  CompassPoint,
  CourseSide,
  ReportingPointLimit,
  SightDensity,
  SightLimit,
  SightQuota,
  type ReportingPointSource,
  type SightKind,
} from './sights.constants';

/** A sight near a leg. */
export interface Sight {
  /** Wikidata item, e.g. "Q151510". */
  readonly id: string;
  /** In the UI language, else English: as Wikidata names it. */
  readonly name: string;
  readonly kind: SightKind;
  readonly latitude: number;
  readonly longitude: number;
  /** From the departure, along the course. */
  readonly alongNm: number;
  /** Off the course line. */
  readonly offNm: number;
  readonly side: CourseSide;
  /** The Wikipedia article in the UI language, else the Wikidata page. */
  readonly url: string;
  /** Wikipedia articles about it: how well known it is. */
  readonly sitelinks: number;
  /** Its size as Wikidata gives it, for telling it from the air; absent: none given. */
  readonly size?: SightSize;
}

/** What Wikidata gives of a sight's size, in meters and square meters. */
export interface SightSize {
  readonly heightM?: number;
  readonly lengthM?: number;
  readonly areaM2?: number;
  readonly elevationM?: number;
}

/** A VFR reporting point near a leg. */
export interface ReportingPoint {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly compulsory: boolean;
  /**
   * Away from both airports, close to the course line: told by its
   * distance along the course from the departure, not by a direction.
   */
  readonly onTheWay: boolean;
  /** The airport it is told from: the nearer end, or the departure for a point on the way. */
  readonly airport: string;
  /** From that airport: straight, or along the course for a point on the way. */
  readonly distanceNm: number;
  readonly direction: CompassPoint;
}

export interface LegReportingPoints {
  readonly source: ReportingPointSource;
  readonly points: readonly ReportingPoint[];
}

/** Where a point lies against a leg's course line. */
export interface CoursePosition {
  readonly alongNm: number;
  /** Signed: positive right of the course. */
  readonly crossNm: number;
}

const DegreesPerHalfTurn = 180;
const FullTurnDegrees = 360;
const toRadians = (degrees: number): number => (degrees * Math.PI) / DegreesPerHalfTurn;
const toDegrees = (radians: number): number => (radians * DegreesPerHalfTurn) / Math.PI;

/** Along-track and cross-track distance of a point from the great circle from → to. */
export function coursePosition(from: GeoPoint, to: GeoPoint, point: GeoPoint): CoursePosition {
  const angular = greatCircleDistanceMeters(from, point) / MeanEarthRadiusMeters;
  const bearing = toRadians(initialCourseTrue(from, point) - initialCourseTrue(from, to));
  const cross = Math.asin(Math.sin(angular) * Math.sin(bearing));
  const along = Math.acos(Math.min(1, Math.cos(angular) / Math.cos(cross)));
  const sign = Math.cos(bearing) < 0 ? -1 : 1;
  const toNm = (radians: number) => (radians * MeanEarthRadiusMeters) / MetersPerNauticalMile;
  return { alongNm: sign * toNm(along), crossNm: toNm(cross) };
}

/** The point a fraction of the way along the great circle. */
export function intermediatePoint(from: GeoPoint, to: GeoPoint, fraction: number): GeoPoint {
  const delta = greatCircleDistanceMeters(from, to) / MeanEarthRadiusMeters;
  if (delta === 0) return from;
  const a = Math.sin((1 - fraction) * delta) / Math.sin(delta);
  const b = Math.sin(fraction * delta) / Math.sin(delta);
  const phi1 = toRadians(from.latitude);
  const phi2 = toRadians(to.latitude);
  const l1 = toRadians(from.longitude);
  const l2 = toRadians(to.longitude);
  const x = a * Math.cos(phi1) * Math.cos(l1) + b * Math.cos(phi2) * Math.cos(l2);
  const y = a * Math.cos(phi1) * Math.sin(l1) + b * Math.cos(phi2) * Math.sin(l2);
  const z = a * Math.sin(phi1) + b * Math.sin(phi2);
  return {
    latitude: toDegrees(Math.atan2(z, Math.hypot(x, y))),
    longitude: toDegrees(Math.atan2(y, x)),
  };
}

export interface GeoBox {
  readonly south: number;
  readonly west: number;
  readonly north: number;
  readonly east: number;
}

const MinutesPerDegree = 60;

/**
 * Boxes that together cover the leg's corridor: one per stretch of about
 * `segmentNm`, each widened by the corridor. Empty for a leg too long to
 * look along or one across the antimeridian.
 */
export function corridorBoxes(
  from: GeoPoint,
  to: GeoPoint,
  corridorNm: number = SightLimit.corridorNm,
): GeoBox[] {
  const lengthNm = greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
  if (lengthNm > SightLimit.maxLegNm) return [];
  if (Math.abs(to.longitude - from.longitude) > DegreesPerHalfTurn) return [];
  const count = Math.max(1, Math.ceil(lengthNm / SightLimit.segmentNm));
  const boxes: GeoBox[] = [];
  for (let index = 0; index < count; index += 1) {
    const start = intermediatePoint(from, to, index / count);
    const end = intermediatePoint(from, to, (index + 1) / count);
    // A nautical mile is a minute of latitude; of longitude it shrinks with the latitude.
    const marginLatitude = corridorNm / MinutesPerDegree;
    const widest = Math.max(Math.abs(start.latitude), Math.abs(end.latitude)) + marginLatitude;
    const marginLongitude =
      marginLatitude / Math.cos(toRadians(Math.min(widest, SightLimit.maxBoxLatitude)));
    boxes.push({
      south: Math.min(start.latitude, end.latitude) - marginLatitude,
      north: Math.max(start.latitude, end.latitude) + marginLatitude,
      west: Math.min(start.longitude, end.longitude) - marginLongitude,
      east: Math.max(start.longitude, end.longitude) + marginLongitude,
    });
  }
  return boxes;
}

/** A found item before it is placed against the leg. */
export interface SightCandidate {
  readonly id: string;
  readonly name: string;
  readonly kind: SightKind;
  readonly latitude: number;
  readonly longitude: number;
  readonly url: string;
  readonly sitelinks: number;
  /** Its size as Wikidata gives it, for telling it from the air; absent: none given. */
  readonly size?: SightSize;
}

const sideOf = (crossNm: number): CourseSide =>
  Math.abs(crossNm) < ReportingPointLimit.onCourseNm
    ? CourseSide.on
    : crossNm > 0
      ? CourseSide.right
      : CourseSide.left;

/** How many sights a leg of this length shows at this density. */
export function sightQuota(lengthNm: number, density: SightDensity): number {
  const segments = Math.max(1, Math.ceil(lengthNm / SightQuota.segmentNm));
  return Math.min(
    SightQuota.max[density],
    Math.max(SightQuota.min[density], Math.round(segments * SightQuota.perSegment[density])),
  );
}

/**
 * The sights worth a look on the leg: inside the corridor, not at the end
 * airports, one per item. Each 20 km of the leg gives its best known one
 * first, so a quiet stretch shows something too; the best known anywhere
 * fill the rest of the quota. Then put in the order they are passed.
 * `quota` is a density, or an exact count.
 */
export function legSights(
  from: GeoPoint,
  to: GeoPoint,
  candidates: readonly SightCandidate[],
  corridorNm: number = SightLimit.corridorNm,
  quota: number | SightDensity = SightDensity.normal,
): Sight[] {
  const lengthNm = greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
  const byId = new Map<string, Sight>();
  for (const candidate of candidates) {
    if (byId.has(candidate.id)) continue;
    const position = coursePosition(from, to, candidate);
    const offNm = Math.abs(position.crossNm);
    if (offNm > corridorNm) continue;
    if (position.alongNm < 0 || position.alongNm > lengthNm) continue;
    const nearEnd =
      greatCircleDistanceMeters(from, candidate) / MetersPerNauticalMile <
        SightLimit.airportClearanceNm ||
      greatCircleDistanceMeters(to, candidate) / MetersPerNauticalMile <
        SightLimit.airportClearanceNm;
    if (nearEnd) continue;
    byId.set(candidate.id, {
      ...candidate,
      alongNm: position.alongNm,
      offNm,
      side: sideOf(position.crossNm),
    });
  }
  const perLeg = typeof quota === 'number' ? quota : sightQuota(lengthNm, quota);
  const perKind = Math.max(SightLimit.perKind, Math.ceil(perLeg / SightQuota.kindShare));
  const ranked = [...byId.values()].sort((a, b) => b.sitelinks - a.sitelinks || a.offNm - b.offNm);
  const ofKind = new Map<SightKind, number>();
  const chosen: Sight[] = [];
  const take = (sight: Sight): boolean => {
    if (chosen.length >= perLeg || chosen.includes(sight)) return false;
    const count = ofKind.get(sight.kind) ?? 0;
    if (count >= perKind) return false;
    const sameplace = chosen.some(
      (other) =>
        greatCircleDistanceMeters(other, sight) / MetersPerNauticalMile < SightLimit.clusterNm,
    );
    if (sameplace) return false;
    ofKind.set(sight.kind, count + 1);
    chosen.push(sight);
    return true;
  };
  // Each stretch's best known first, the better known stretches first.
  const segment = (sight: Sight) => Math.floor(sight.alongNm / SightQuota.segmentNm);
  const bestOfSegment = new Map<number, Sight[]>();
  for (const sight of ranked) {
    const list = bestOfSegment.get(segment(sight)) ?? [];
    list.push(sight);
    bestOfSegment.set(segment(sight), list);
  }
  const firsts = [...bestOfSegment.values()].sort(
    (a, b) => (b[0]?.sitelinks ?? 0) - (a[0]?.sitelinks ?? 0),
  );
  for (const list of firsts) for (const sight of list) if (take(sight)) break;
  for (const sight of ranked) take(sight);
  return chosen.sort((a, b) => a.alongNm - b.alongNm);
}

/** The compass point of a true course. */
export function compassPoint(courseTrue: number): CompassPoint {
  const sector = FullTurnDegrees / CompassPoint.length;
  const index = Math.round(
    (((courseTrue % FullTurnDegrees) + FullTurnDegrees) % FullTurnDegrees) / sector,
  );
  return CompassPoint[index % CompassPoint.length] ?? CompassPoint[0];
}

/** A reporting point as the source gives it. */
export interface ReportingPointCandidate {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly compulsory: boolean;
}

/** An end airport of the leg. */
export interface LegEnd extends GeoPoint {
  readonly ident: string;
}

/** Departure points first, then those on the way, then the destination's. */
const Group = { departure: 0, onTheWay: 1, destination: 2 } as const;

/**
 * The reporting points of a leg: around either end airport, each told
 * from the nearer end by distance and compass point, and close to the
 * course line on the way, told by the distance along the course; each
 * group nearest first (on the way: in the order passed), at most
 * `perAirport` in each.
 */
export function legReportingPoints(
  from: LegEnd,
  to: LegEnd,
  candidates: readonly ReportingPointCandidate[],
): ReportingPoint[] {
  const lengthNm = greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
  const found: ReportingPoint[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const fromNm = greatCircleDistanceMeters(from, candidate) / MetersPerNauticalMile;
    const toNm = greatCircleDistanceMeters(to, candidate) / MetersPerNauticalMile;
    const position = coursePosition(from, to, candidate);
    const onTheWay =
      Math.abs(position.crossNm) <= ReportingPointLimit.corridorNm &&
      position.alongNm >= 0 &&
      position.alongNm <= lengthNm;
    const near = Math.min(fromNm, toNm) <= ReportingPointLimit.aroundAirportNm;
    if (!near && !onTheWay) continue;
    const key = [candidate.name, candidate.latitude, candidate.longitude].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const end = fromNm <= toNm ? from : to;
    found.push({
      ...candidate,
      onTheWay: !near,
      airport: near ? end.ident : from.ident,
      distanceNm: near ? Math.min(fromNm, toNm) : position.alongNm,
      direction: compassPoint(initialCourseTrue(end, candidate)),
    });
  }
  const group = (point: ReportingPoint) =>
    point.onTheWay
      ? Group.onTheWay
      : point.airport === from.ident
        ? Group.departure
        : Group.destination;
  const sorted = found.sort((a, b) => group(a) - group(b) || a.distanceNm - b.distanceNm);
  const shown = new Map<number, number>();
  return sorted.filter((point) => {
    const count = shown.get(group(point)) ?? 0;
    shown.set(group(point), count + 1);
    return count < ReportingPointLimit.perAirport;
  });
}
