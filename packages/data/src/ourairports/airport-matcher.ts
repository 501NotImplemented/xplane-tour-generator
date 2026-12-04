/**
 * Ties apt.dat airports to OurAirports rows. Measured on a full X-Plane 12.4
 * install (42,755 airports): about 69 % share a code with an OurAirports row,
 * and most of the rest have one within 2 km.
 *
 * 1. By code: the apt.dat ident, ICAO, FAA or local code against OurAirports'
 *    ident, ICAO, GPS and local codes; the row must lie within 20 km, because
 *    local codes repeat from one country to the next.
 * 2. By position: the nearest row of a fitting type within 2 km.
 *
 * An airport left without a match still gets a country: that of the nearest
 * OurAirports row within 30 km.
 */
import { greatCircleDistanceMeters, type GeoPoint } from '@xtour/core';
import type { AirportKind } from '../apt-dat/apt-dat-types';
import {
  GridCellDegrees,
  MatchDistanceMeters,
  MaxLongitudeCells,
  MetersPerDegreeLatitude,
} from './ourairports.constants';
import { OurAirportType, type OurAirport } from './ourairports';

/** The fields matching needs: what the database keeps of an OurAirports row. */
export type MatchableOurAirport = Pick<
  OurAirport,
  | 'id'
  | 'ident'
  | 'type'
  | 'latitude'
  | 'longitude'
  | 'isoCountry'
  | 'icaoCode'
  | 'gpsCode'
  | 'localCode'
>;

export interface MatchableAirport extends GeoPoint {
  readonly ident: string;
  readonly kind: AirportKind | string;
  readonly icaoCode: string | null;
  readonly faaCode: string | null;
  readonly localCode: string | null;
}

export interface AirportMatch {
  /** The OurAirports row of this airport, or null. */
  readonly ourAirportId: number | null;
  /** ISO 3166-1 alpha-2, from the match or the nearest row; null when nothing is near. */
  readonly isoCountry: string | null;
}

/** A row whose ident is the code counts as this much closer than one sharing another code. */
const IdentDistanceWeight = 0.5;
const DegreesPerHalfTurn = 180;
const Half = 0.5;

const FittingTypes: Record<string, readonly string[]> = {
  heliport: [OurAirportType.heliport, OurAirportType.closed],
  'seaplane-base': [OurAirportType.seaplaneBase, OurAirportType.closed],
};
const LandTypes: readonly string[] = [
  OurAirportType.large,
  OurAirportType.medium,
  OurAirportType.small,
  OurAirportType.closed,
  OurAirportType.balloonport,
];

export class AirportMatcher {
  private readonly byCode = new Map<string, MatchableOurAirport[]>();
  private readonly grid = new Map<string, MatchableOurAirport[]>();

  constructor(rows: Iterable<MatchableOurAirport>) {
    for (const row of rows) {
      for (const code of new Set([row.ident, row.icaoCode, row.gpsCode, row.localCode])) {
        if (code) addTo(this.byCode, code, row);
      }
      addTo(this.grid, cellKey(cellOf(row.latitude), wrapColumn(cellOf(row.longitude))), row);
    }
  }

  match(airport: MatchableAirport): AirportMatch {
    const byCode = this.matchByCode(airport);
    if (byCode) return { ourAirportId: byCode.id, isoCountry: byCode.isoCountry || null };

    const fitting = FittingTypes[airport.kind] ?? LandTypes;
    const byPosition = this.nearest(airport, MatchDistanceMeters.byPosition, (row) =>
      fitting.includes(row.type),
    );
    if (byPosition)
      return { ourAirportId: byPosition.id, isoCountry: byPosition.isoCountry || null };

    const near = this.nearest(airport, MatchDistanceMeters.forCountry, () => true);
    return { ourAirportId: null, isoCountry: near?.isoCountry || null };
  }

  private matchByCode(airport: MatchableAirport): MatchableOurAirport | undefined {
    for (const code of [airport.ident, airport.icaoCode, airport.faaCode, airport.localCode]) {
      if (!code) continue;
      let best: MatchableOurAirport | undefined;
      let bestDistance: number = MatchDistanceMeters.byCode;
      for (const row of this.byCode.get(code) ?? []) {
        const distance = greatCircleDistanceMeters(airport, row);
        // An exact ident wins over a closer row that only shares a local code.
        const rank = row.ident === code ? distance * IdentDistanceWeight : distance;
        if (rank <= bestDistance) {
          best = row;
          bestDistance = rank;
        }
      }
      if (best) return best;
    }
    return undefined;
  }

  private nearest(
    point: GeoPoint,
    radiusMeters: number,
    accept: (row: MatchableOurAirport) => boolean,
  ): MatchableOurAirport | undefined {
    const latitudeCells = Math.ceil(radiusMeters / MetersPerDegreeLatitude / GridCellDegrees);
    const metersPerDegreeLongitude =
      MetersPerDegreeLatitude * Math.cos((point.latitude * Math.PI) / DegreesPerHalfTurn);
    const longitudeCells = Math.min(
      MaxLongitudeCells * Half,
      Math.ceil(radiusMeters / Math.max(1, metersPerDegreeLongitude) / GridCellDegrees),
    );
    const row0 = cellOf(point.latitude);
    const column0 = cellOf(point.longitude);
    let best: MatchableOurAirport | undefined;
    let bestDistance = radiusMeters;
    for (let dy = -latitudeCells; dy <= latitudeCells; dy += 1) {
      for (let dx = -longitudeCells; dx <= longitudeCells; dx += 1) {
        for (const row of this.grid.get(cellKey(row0 + dy, wrapColumn(column0 + dx))) ?? []) {
          if (!accept(row)) continue;
          const distance = greatCircleDistanceMeters(point, row);
          if (distance <= bestDistance) {
            best = row;
            bestDistance = distance;
          }
        }
      }
    }
    return best;
  }
}

function cellOf(degrees: number): number {
  return Math.floor(degrees / GridCellDegrees);
}

/** Longitude cells wrap around the antimeridian. */
function wrapColumn(column: number): number {
  return ((column % MaxLongitudeCells) + MaxLongitudeCells) % MaxLongitudeCells;
}

function cellKey(row: number, column: number): string {
  return `${row}:${column}`;
}

function addTo<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}
