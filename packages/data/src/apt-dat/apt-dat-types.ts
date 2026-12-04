/**
 * One airport as read from `apt.dat`, before it reaches the database.
 * Values keep the file's units: elevation in feet, runway sizes in meters.
 */
import type { GeoPoint } from '@xtour/core';
import type { FrequencyKind, StartLocationType, SurfaceCategory } from './apt-dat.constants';

export const AirportKind = {
  land: 'land',
  seaplaneBase: 'seaplane-base',
  heliport: 'heliport',
} as const;
export type AirportKind = (typeof AirportKind)[keyof typeof AirportKind];

export const RunwayKind = { land: 'land', water: 'water', helipad: 'helipad' } as const;
export type RunwayKind = (typeof RunwayKind)[keyof typeof RunwayKind];

export interface RunwayEnd extends GeoPoint {
  readonly number: string;
  readonly displacedThresholdMeters: number;
}

export interface Runway {
  readonly kind: RunwayKind;
  /** "04/22" for runways, the designator ("H1") for helipads. */
  readonly name: string;
  readonly lengthMeters: number;
  readonly widthMeters: number;
  readonly surface: SurfaceCategory;
  /** The raw surface code, for the filters that need the X-Plane detail. */
  readonly surfaceCode: number;
  /** Both ends; a helipad has one point, its centre. */
  readonly ends: readonly RunwayEnd[];
}

/** A ramp start (row 1300): where an aircraft can be parked at the start of a flight. */
export interface StartLocation extends GeoPoint {
  readonly name: string;
  readonly type: StartLocationType;
  readonly headingDegrees: number;
  /** "heavy|jets|turboprops|props|helos|fighters" or "all", as in the file. */
  readonly aircraftTypes: string;
}

export interface Frequency {
  readonly kind: FrequencyKind;
  readonly megahertz: number;
  readonly name: string;
}

export interface AptAirport {
  /** The airport code in the header: ICAO, or a local/FAA code, or an X-Plane id. */
  readonly ident: string;
  readonly kind: AirportKind;
  readonly name: string;
  readonly elevationFeet: number;
  /** `datum_lat/lon` when present, else the centre of the runways and helipads. */
  readonly position: GeoPoint;
  readonly icaoCode: string | null;
  readonly iataCode: string | null;
  readonly faaCode: string | null;
  readonly localCode: string | null;
  /** ISO 3166-1 alpha-3, when the file gives one. */
  readonly countryCode: string | null;
  readonly countryName: string | null;
  readonly regionCode: string | null;
  readonly state: string | null;
  readonly city: string | null;
  readonly closed: boolean;
  /** `gui_label`: '3D' for airports with 3D Gateway scenery, '2D' otherwise; null if absent. */
  readonly guiLabel: string | null;
  readonly runways: readonly Runway[];
  readonly startLocations: readonly StartLocation[];
  readonly frequencies: readonly Frequency[];
}

/** What a parse found besides airports, for the import log. */
export interface AptDatParseIssues {
  /** Airports with no datum and no runway or helipad: nowhere to put them. */
  readonly withoutPosition: string[];
  /** Rows of a known code that could not be read. */
  readonly malformedRows: number;
}
