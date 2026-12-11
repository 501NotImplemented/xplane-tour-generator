/**
 * The airspaces a leg's course line passes through, in the order they
 * are met: a VFR pilot plans around a CTR or a danger area, or calls for
 * a clearance. Pure: the polygons come from the caller (openAIP).
 */
import { MetersPerNauticalMile } from '../geo/geo.constants';
import { greatCircleDistanceMeters, type GeoPoint } from '../geo/great-circle';
import {
  AirspaceLimit,
  AltitudeDatum,
  AltitudeUnit,
  type AirspaceKind,
  type AirspaceSource,
} from './airspace.constants';
import type { AreaOutline } from '../geo/area-outline';
import { intermediatePoint, type LegEnd } from './leg-sights';

/** A floor or a ceiling. */
export interface AltitudeLimit {
  readonly value: number;
  readonly unit: AltitudeUnit;
  readonly datum: AltitudeDatum;
}

/** Longitude, latitude: the GeoJSON order. */
export type Corner = readonly [number, number];

/** An airspace as the source gives it. */
export interface AirspaceCandidate {
  readonly name: string;
  readonly kind: AirspaceKind;
  /** "A"–"G"; null when unclassified. */
  readonly icaoClass: string | null;
  readonly lower: AltitudeLimit;
  readonly upper: AltitudeLimit;
  /** The outer ring, closed. */
  readonly polygon: readonly Corner[];
}

/** An airspace on the leg. */
export interface LegAirspace extends AirspaceCandidate {
  /** Where the course line enters it, from the departure; 0 when the leg starts inside. */
  readonly entryNm: number;
  /** Where it leaves; the leg's length when the leg ends inside. */
  readonly exitNm: number;
}

export interface LegAirspaces {
  readonly source: AirspaceSource;
  readonly airspaces: readonly LegAirspace[];
}

const FeetPerMeter = 3.28084;
const FeetPerFlightLevel = 100;
/** A polygon needs three corners. */
const MinCorners = 3;
/** "FL 065". */
const FlightLevelDigits = 3;

/** A limit in feet, roughly: ground and sea level alike, for sorting and the VFR floor. */
export function limitFeet(limit: AltitudeLimit): number {
  if (limit.unit === AltitudeUnit.flightLevel) return limit.value * FeetPerFlightLevel;
  if (limit.unit === AltitudeUnit.meters) return limit.value * FeetPerMeter;
  return limit.value;
}

/** Ray casting on longitude and latitude: good enough for areas tens of miles across. */
export function insidePolygon(point: GeoPoint, polygon: readonly Corner[]): boolean {
  let inside = false;
  const x = point.longitude;
  const y = point.latitude;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i] as Corner;
    const [xj, yj] = polygon[j] as Corner;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

interface Box {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

function polygonBox(polygon: readonly Corner[]): Box {
  const longitudes = polygon.map(([longitude]) => longitude);
  const latitudes = polygon.map(([, latitude]) => latitude);
  return {
    west: Math.min(...longitudes),
    south: Math.min(...latitudes),
    east: Math.max(...longitudes),
    north: Math.max(...latitudes),
  };
}

const inBox = (point: GeoPoint, box: Box) =>
  point.longitude >= box.west &&
  point.longitude <= box.east &&
  point.latitude >= box.south &&
  point.latitude <= box.north;

/**
 * The airspaces the leg's course line passes through below the VFR
 * ceiling, in the order they are entered (lower floor first at one
 * place), at most `perLeg`.
 */
export function legAirspaces(
  from: LegEnd,
  to: LegEnd,
  candidates: readonly AirspaceCandidate[],
): LegAirspace[] {
  const lengthNm = greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
  const steps = Math.max(1, Math.ceil(lengthNm / AirspaceLimit.sampleNm));
  const samples = Array.from({ length: steps + 1 }, (_, step) => ({
    point: intermediatePoint(from, to, step / steps),
    alongNm: (lengthNm * step) / steps,
  }));
  const found: LegAirspace[] = [];
  for (const candidate of candidates) {
    if (limitFeet(candidate.lower) >= AirspaceLimit.maxFloorFeet) continue;
    if (candidate.polygon.length < MinCorners) continue;
    const box = polygonBox(candidate.polygon);
    if (box.north - box.south > AirspaceLimit.maxSpanDegrees) continue;
    let entryNm: number | undefined;
    let exitNm = 0;
    for (const sample of samples) {
      if (!inBox(sample.point, box) || !insidePolygon(sample.point, candidate.polygon)) continue;
      entryNm ??= sample.alongNm;
      exitNm = sample.alongNm;
    }
    if (entryNm !== undefined) found.push({ ...candidate, entryNm, exitNm });
  }
  return found
    .sort(
      (a, b) =>
        a.entryNm - b.entryNm ||
        limitFeet(a.lower) - limitFeet(b.lower) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, AirspaceLimit.perLeg);
}

/** "GND", "2500 ft", "1000 ft AGL", "FL 100", "500 m". */
export function limitText(limit: AltitudeLimit): string {
  if (limit.datum === AltitudeDatum.ground && limit.value === 0) return 'GND';
  if (limit.unit === AltitudeUnit.flightLevel)
    return `FL ${String(limit.value).padStart(FlightLevelDigits, '0')}`;
  const unit = limit.unit === AltitudeUnit.meters ? 'm' : 'ft';
  const datum = limit.datum === AltitudeDatum.ground ? ' AGL' : ' MSL';
  return `${limit.value} ${unit}${datum}`;
}

/**
 * The countries the course line flies over between its airports, in the
 * order they are met, without the airports' own: their airspaces are
 * fetched too (a leg from Poland to Hungary crosses Slovakia). Tested every
 * `countrySampleNm` against the outer rings of the outlines; at most
 * `maxCountriesOnTheWay`.
 */
export function countriesOnTheWay(
  from: LegEnd & { readonly country: string | null },
  to: LegEnd & { readonly country: string | null },
  outlines: readonly AreaOutline[],
): string[] {
  const rings = outlines.flatMap((outline) =>
    outline.polygons.flatMap((polygon) => {
      const ring = polygon[0];
      return ring === undefined || ring.length < MinCorners
        ? []
        : [{ code: outline.code, ring, box: polygonBox(ring) }];
    }),
  );
  const lengthNm = greatCircleDistanceMeters(from, to) / MetersPerNauticalMile;
  const steps = Math.max(1, Math.ceil(lengthNm / AirspaceLimit.countrySampleNm));
  const ends = new Set([from.country, to.country]);
  const found: string[] = [];
  for (let step = 1; step < steps; step += 1) {
    const point = intermediatePoint(from, to, step / steps);
    for (const { code, ring, box } of rings) {
      if (ends.has(code) || found.includes(code)) continue;
      if (!inBox(point, box) || !insidePolygon(point, ring)) continue;
      found.push(code);
      if (found.length >= AirspaceLimit.maxCountriesOnTheWay) return found;
    }
  }
  return found;
}
