/**
 * What the route generator reads and writes. It reads a pool of airports
 * (the database fills it; the generator does not know where they came from)
 * and writes candidates: routes with their legs, alternates, warnings and a
 * score that shows its parts.
 */
import type { AircraftClassId, RouteTopology } from './generator.constants';

export interface GeneratorRunway {
  readonly lengthMeters: number;
  /** apt.dat surface: asphalt, concrete, grass, dirt, gravel, water, ... */
  readonly surface: string;
}

export interface GeneratorAirport {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  /** land | seaplane-base | heliport */
  readonly kind: string;
  readonly closed: boolean;
  /** ISO 3166-1 alpha-2 */
  readonly isoCountry: string | null;
  /** OurAirports type; null when unmatched. */
  readonly airportType: string | null;
  readonly scheduledService: boolean;
  readonly installedScenery: boolean;
  /** Land and water runways; helipads left out. */
  readonly runways: readonly GeneratorRunway[];
}

export interface GeneratorRequest {
  readonly topology: RouteTopology;
  readonly departure: string;
  /** Point-to-point only. */
  readonly destination?: string;
  /** Intermediate stops (point-to-point) or stops before returning (radial loop). */
  readonly stops: number;
  readonly aircraftClass: AircraftClassId;
  /** Overrides of the class's leg range, in nautical miles. */
  readonly legMinNm?: number;
  readonly legMaxNm?: number;
  /** Stay away from hubs; default from the aircraft class. */
  readonly avoidHubs?: boolean;
  /** Closed airports may be stops (simulation-only regions, section 4). */
  readonly allowClosed?: boolean;
  /** Only these countries (ISO alpha-2) for stops and alternates. */
  readonly countries?: readonly string[];
  readonly excluded?: readonly string[];
  readonly candidates?: number;
  readonly seed: number;
}

export const WarningCode = {
  /** No alternate within the diversion radius (section 4). */
  noAlternate: 'no-alternate',
  /** A hub was used because nothing else fits (section 5, rule 2). */
  hubUsed: 'hub-used',
  closedAirport: 'closed-airport',
} as const;
export type WarningCode = (typeof WarningCode)[keyof typeof WarningCode];

export interface RouteWarning {
  readonly code: WarningCode;
  /** Leg index (0-based) the warning is about, when it is about one. */
  readonly leg?: number;
  readonly ident?: string;
  readonly radiusNm?: number;
}

export interface Alternate {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly distanceNm: number;
  /** True course from the leg's destination, degrees. */
  readonly bearingTrue: number;
  readonly longestRunwayMeters: number;
}

export interface RouteLeg {
  readonly from: string;
  readonly to: string;
  readonly distanceNm: number;
  readonly courseTrue: number;
  readonly alternates: readonly Alternate[];
}

export interface ScoreBreakdown {
  readonly legFit: number;
  readonly variety: number;
  readonly scenery: number;
  readonly gaSuitability: number;
  readonly alternates: number;
  readonly spread: number;
  /** Weighted mean of the parts, 0–100. */
  readonly total: number;
}

export interface RouteCandidate {
  /** Departure, stops, last destination; a loop ends where it began. */
  readonly airports: readonly GeneratorAirport[];
  readonly legs: readonly RouteLeg[];
  readonly totalNm: number;
  readonly score: ScoreBreakdown;
  readonly warnings: readonly RouteWarning[];
}

export interface GeneratorResult {
  readonly request: GeneratorRequest;
  readonly candidates: readonly RouteCandidate[];
  /** Why nothing came out, when nothing did. */
  readonly problem?: GeneratorProblem;
}

export const GeneratorProblem = {
  unknownDeparture: 'unknown-departure',
  unknownDestination: 'unknown-destination',
  noDestination: 'no-destination',
  departureUnsuitable: 'departure-unsuitable',
  noRoute: 'no-route',
} as const;
export type GeneratorProblem = (typeof GeneratorProblem)[keyof typeof GeneratorProblem];
