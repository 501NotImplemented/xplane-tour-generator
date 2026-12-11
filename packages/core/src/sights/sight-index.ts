/**
 * The world's well-known sights the generator scores routes by
 * (data/areas/sights.json.gz, made by scripts/build-sights.mjs): Wikidata
 * items of the classes in `SightClasses` known to at least ten Wikipedias.
 * Shipped with the application, so a route is scored the same way every
 * time and no lookup slows the generator down. A leg's own list (the tour
 * view, the booklet) still comes from the live lookup, with lesser-known
 * sights too.
 */
import type { GeoPoint } from '../geo/great-circle';
import { greatCircleDistanceNm } from '../geo/great-circle';
import { SightClasses, SightLimit, type SightKind } from './sights.constants';
import { coursePosition } from './leg-sights';

/** The shipped file: each sight as [id, longitude, latitude, sitelinks, class index]. */
export interface WorldSights {
  readonly builtOn: string;
  readonly minSitelinks: number;
  /** Wikidata classes, in the order the sights' class index counts them. */
  readonly classes: readonly string[];
  readonly sights: readonly (readonly [number, number, number, number, number])[];
}

export interface SightPoint extends GeoPoint {
  /** Wikidata item number: Q151510 is 151510. */
  readonly id: number;
  readonly sitelinks: number;
  readonly kind: SightKind;
}

/** Grid cells of this many degrees: a leg looks only at the cells its box touches. */
const CellDegrees = 1;
const NmPerDegree = 60;
const DegreesPerNm = 1 / NmPerDegree;
const MaxLatitude = 89;
const HalfTurnDegrees = 180;
const DegreesToRadians = Math.PI / HalfTurnDegrees;

const cellKey = (row: number, column: number): string => `${row}:${column}`;

/** Sights by grid cell, for the corridor of many legs. */
export class SightIndex {
  private readonly cells = new Map<string, SightPoint[]>();

  constructor(
    points: readonly SightPoint[],
    /** When the shipped set was built, YYYY-MM-DD. */
    readonly builtOn = '',
  ) {
    for (const point of points) {
      const key = cellKey(
        Math.floor(point.latitude / CellDegrees),
        Math.floor(point.longitude / CellDegrees),
      );
      const cell = this.cells.get(key);
      if (cell === undefined) this.cells.set(key, [point]);
      else cell.push(point);
    }
  }

  get size(): number {
    let count = 0;
    for (const cell of this.cells.values()) count += cell.length;
    return count;
  }

  /** The sights in the box around both points, widened by `marginNm`. */
  around(from: GeoPoint, to: GeoPoint, marginNm: number): SightPoint[] {
    const latMargin = marginNm * DegreesPerNm;
    const south = Math.max(-MaxLatitude, Math.min(from.latitude, to.latitude) - latMargin);
    const north = Math.min(MaxLatitude, Math.max(from.latitude, to.latitude) + latMargin);
    const widest = Math.max(Math.abs(south), Math.abs(north));
    const lonMargin = latMargin / Math.cos(widest * DegreesToRadians);
    const west = Math.min(from.longitude, to.longitude) - lonMargin;
    const east = Math.max(from.longitude, to.longitude) + lonMargin;
    const found: SightPoint[] = [];
    for (
      let row = Math.floor(south / CellDegrees);
      row <= Math.floor(north / CellDegrees);
      row += 1
    ) {
      for (
        let column = Math.floor(west / CellDegrees);
        column <= Math.floor(east / CellDegrees);
        column += 1
      ) {
        for (const point of this.cells.get(cellKey(row, column)) ?? []) {
          if (
            point.latitude >= south &&
            point.latitude <= north &&
            point.longitude >= west &&
            point.longitude <= east
          )
            found.push(point);
        }
      }
    }
    return found;
  }
}

/** The index of the shipped file; classes it does not know are left out. */
export function sightIndexOf(world: WorldSights): SightIndex {
  const points: SightPoint[] = [];
  for (const [id, longitude, latitude, sitelinks, classIndex] of world.sights) {
    const kind = SightClasses[world.classes[classIndex] ?? ''];
    if (kind !== undefined) points.push({ id, longitude, latitude, sitelinks, kind });
  }
  return new SightIndex(points, world.builtOn);
}

/**
 * The places worth seeing a leg passes: well-known sights within the
 * corridor (`SightLimit.corridorNm`) of the course line, not in either
 * airport's circuit, sights closer than `clusterNm` counted as one place.
 * Undefined for a leg too long to look for sights on (flown high and fast)
 * or across the antimeridian.
 */
export function legSightPlaces(
  from: GeoPoint,
  to: GeoPoint,
  index: SightIndex,
): SightPoint[] | undefined {
  if (greatCircleDistanceNm(from, to) > SightLimit.maxLegNm) return undefined;
  if (Math.abs(from.longitude - to.longitude) > HalfTurnDegrees) return undefined;
  const lengthNm = greatCircleDistanceNm(from, to);
  const inside = index
    .around(from, to, SightLimit.corridorNm)
    .filter((point) => {
      if (greatCircleDistanceNm(from, point) < SightLimit.airportClearanceNm) return false;
      if (greatCircleDistanceNm(to, point) < SightLimit.airportClearanceNm) return false;
      const { alongNm, crossNm } = coursePosition(from, to, point);
      return alongNm >= 0 && alongNm <= lengthNm && Math.abs(crossNm) <= SightLimit.corridorNm;
    })
    .sort((a, b) => b.sitelinks - a.sitelinks || a.id - b.id);
  // The best known stands for the sights around it.
  const places: SightPoint[] = [];
  for (const point of inside) {
    if (places.some((place) => greatCircleDistanceNm(place, point) < SightLimit.clusterNm))
      continue;
    places.push(point);
  }
  return places;
}
