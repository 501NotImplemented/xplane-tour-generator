/**
 * What the route generator reads and writes. It reads a pool of airports
 * (the database fills it; the generator does not know where they came from)
 * and writes candidates: routes with their legs, alternates, warnings and a
 * score that shows its parts.
 */
import type { FolderScenery } from '../airports/scenery-folder';
import type { MustPassPoint } from './must-pass';
import type { TourWaypoint } from '../tour/tour-types';
import type { LnmRunwayType } from '../aircraft/runway-need';
import type { TourEvent } from '../event/event';
import type {
  AircraftClassId,
  RouteTopology,
  RunwayKindName,
  ScoreWeights,
  StopSurface,
} from './generator.constants';

export interface GeneratorRunway {
  readonly lengthMeters: number;
  /** apt.dat surface: asphalt, concrete, grass, dirt, gravel, water, ... */
  readonly surface: string;
  /** land, water or helipad; absent: land. */
  readonly kind?: RunwayKindName;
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
  /** ISO 3166-2 (OurAirports' `iso_region`); absent when unmatched. */
  readonly isoRegion?: string;
  /** OurAirports type; null when unmatched. */
  readonly airportType: string | null;
  readonly scheduledService: boolean;
  /** A custom scenery pack has it. */
  readonly installedScenery: boolean;
  /** 3D scenery from the Scenery Gateway, shipped with X-Plane; absent: no. */
  readonly gateway3d?: boolean;
  /** By name and location indicator (military-airfield.ts). */
  readonly military: boolean;
  /** Field elevation from apt.dat, feet (for flight plans). */
  readonly elevationFeet?: number;
  /** Land and water runways and helipads. */
  readonly runways: readonly GeneratorRunway[];
  /** A pack in one of the pilot's scenery folders has it (scenery-folder.ts). */
  readonly sceneryFolder?: true;
  /**
   * Not in X-Plane's airports: a field a plan flies to that X-Plane does
   * not have (yet), placed where the plan puts it, with no runways known;
   * or one that only a pack in a scenery folder has, with its runways.
   */
  readonly notInXPlane?: boolean;
}

export interface GeneratorRequest {
  readonly topology: RouteTopology;
  readonly departure: string;
  /** Point-to-point only. */
  readonly destination?: string;
  /**
   * An event at the destination (event.ts): the tour is planned to land
   * before its first day and is an Event Destination tour.
   */
  readonly event?: TourEvent | undefined;
  /**
   * Intermediate stops (point-to-point), stops before returning (radial
   * loop), or the number of spokes (hub and spoke).
   */
  readonly stops: number;
  /** Hub and spoke: stops on each spoke before it returns to the base (default 1). */
  readonly spokeStops?: number;
  readonly aircraftClass: AircraftClassId;
  /** Overrides of the class's leg range, in nautical miles. */
  readonly legMinNm?: number;
  readonly legMaxNm?: number;
  /** Stay away from hubs; default from the aircraft class. */
  readonly avoidHubs?: boolean;
  /** Closed airports may be stops (simulation-only regions, section 4). */
  readonly allowClosed?: boolean;
  /** Military airfields may be stops and alternates. */
  readonly allowMilitary?: boolean;
  /** Longest route, nautical miles. */
  readonly maxTotalNm?: number;
  /** Radial loop, hub and spoke: farthest a stop may be from the base, nautical miles. */
  readonly maxRadiusNm?: number;
  /** Only these countries (ISO alpha-2) for stops and alternates. */
  readonly countries?: readonly string[];
  readonly excluded?: readonly string[];
  /**
   * Airports not to stop at, though they may be the departure, the
   * destination or an alternate: the airports already visited ("only
   * airports I have not visited"). The client sends the list, so a saved
   * request gives the same routes again.
   */
  readonly avoided?: readonly string[];
  /**
   * Airports to prefer as stops (a preset's preferred source, such as the
   * Ukrainian airfields repository): they are chosen more often. Sent as a
   * list for the same reason as `avoided`.
   */
  readonly preferred?: readonly string[];
  /** Stops only within this many nautical miles of an airport (a series' area). */
  readonly within?: { readonly ident: string; readonly radiusNm: number };
  /** Stops only with a runway of this surface. */
  readonly stopSurface?: StopSurface;
  /** Stops only at airports with installed custom scenery. */
  readonly sceneryOnly?: boolean;
  /**
   * What to do with airports whose scenery waits in a scenery folder;
   * absent: prefer them. `only`, with `sceneryOnly`, allows either kind.
   */
  readonly folderScenery?: FolderScenery;
  /**
   * Clear customs at the border: a leg into another country (both not in
   * Schengen) leaves from and lands at an airport of entry, put in as a
   * stop where needed (customs.ts). Absent: off.
   */
  readonly clearCustoms?: boolean;
  /** The user's weights of the score's parts; absent: balanced. */
  readonly scoreWeights?: ScoreWeights;
  /**
   * Prefer routes past well-known sights: the score's sights part counts
   * (the shipped set, sight-index.ts).
   */
  readonly preferSights?: boolean;
  /**
   * Places to fly over: each becomes a waypoint of the leg it bends least
   * (must-pass.ts). Routes whose bent legs stay within the longest leg
   * are kept when there are any.
   */
  readonly mustPass?: readonly MustPassPoint[];
  readonly candidates?: number;
  readonly seed: number;
  /** Planned departure of the first leg, ISO 8601 UTC: daylight and magnetic variation. */
  readonly plannedAt: string;
}

/** A request as a client sends it: the server draws a seed and takes "now" when absent. */
export type GeneratorRequestInput = Omit<GeneratorRequest, 'seed' | 'plannedAt'> & {
  /** A number, or a text the seed is made from ("alaska-2026"). */
  readonly seed?: number | string;
  readonly plannedAt?: string;
};

export const WarningCode = {
  /** No alternate within the diversion radius (section 4). */
  noAlternate: 'no-alternate',
  /** A hub was used because nothing else fits (section 5, rule 2). */
  hubUsed: 'hub-used',
  closedAirport: 'closed-airport',
  /** A VFR leg that cannot be flown in civil daylight (section 4). */
  darkLeg: 'dark-leg',
  /** A military airfield the user chose as departure or destination. */
  militaryAirport: 'military-airport',
  /**
   * No runway the pilot's aircraft takes, by its Little Navmap performance
   * file (runway length and type); not checked without one.
   */
  unsuitableAirport: 'unsuitable-airport',
  /** A leg outside the leg range (after an edit): longer than the class flies, or very short. */
  legTooLong: 'leg-too-long',
  legTooShort: 'leg-too-short',
  /** A stop in a country whose airspace is closed to civil flights: fly it in the simulator only. */
  simulationOnly: 'simulation-only',
  /** A stop X-Plane does not have: its scenery has to be added before it is flown. */
  notInXPlane: 'not-in-xplane',
  /** Clear customs: a border leg's airport (`ident`) is not an airport of entry. */
  customsMissing: 'customs-missing',
  /** Clear customs: a border leg's country (`ident`) has no list of airports of entry. */
  customsNotCovered: 'customs-not-covered',
} as const;
export type WarningCode = (typeof WarningCode)[keyof typeof WarningCode];

export interface RouteWarning {
  readonly code: WarningCode;
  /** Leg index (0-based) the warning is about, when it is about one. */
  readonly leg?: number;
  readonly ident?: string;
  readonly radiusNm?: number;
  /** The leg range limit a leg breaks, nautical miles. */
  readonly limitNm?: number;
  /** An unsuitable airport: its longest runway the aircraft takes, meters (0: none). */
  readonly longestMeters?: number;
  /** An unsuitable airport: the runway the aircraft needs, meters; null: any length. */
  readonly needMeters?: number | null;
  /** An unsuitable airport: the runway type the aircraft needs (Little Navmap's). */
  readonly runwayType?: LnmRunwayType | null;
  /** An unsuitable airport: the aircraft, as its performance file names it. */
  readonly aircraftName?: string;
}

export interface Alternate {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly distanceNm: number;
  /** True course from the leg's destination, degrees. */
  readonly bearingTrue: number;
  readonly bearingMagnetic: number;
  readonly longestRunwayMeters: number;
}

export interface RouteLeg {
  readonly from: string;
  readonly to: string;
  readonly distanceNm: number;
  /** Initial great-circle course. */
  readonly courseTrue: number;
  readonly courseMagnetic: number;
  /** Magnetic variation at the departure, degrees east. */
  readonly variation: number;
  /** ISO 8601 UTC. */
  readonly departAt: string;
  readonly arriveAt: string;
  /** Block minutes: cruise time plus taxi, climb and circuit. */
  readonly minutes: number;
  readonly alternates: readonly Alternate[];
}

export interface ScoreBreakdown {
  readonly legFit: number;
  readonly variety: number;
  readonly scenery: number;
  readonly gaSuitability: number;
  readonly alternates: number;
  readonly spread: number;
  /** Share of legs in civil daylight (always full for IFR classes). */
  readonly daylight: number;
  /**
   * Places worth seeing along the legs (preferSights); absent when not
   * scored: not asked for, or no leg short enough to look.
   */
  readonly sights?: number;
  /** Weighted mean of the parts, 0–100. */
  readonly total: number;
}

export interface RouteCandidate {
  /** Departure, stops, last destination; a loop ends where it began. */
  readonly airports: readonly GeneratorAirport[];
  readonly legs: readonly RouteLeg[];
  readonly totalNm: number;
  /** Sum of the legs' block minutes. */
  readonly flightMinutes: number;
  /** Flying days: one more for every night stop. */
  readonly days: number;
  readonly score: ScoreBreakdown;
  readonly warnings: readonly RouteWarning[];
  /** Per leg: the places the request asks to fly over (must-pass.ts). */
  readonly waypoints?: readonly (readonly TourWaypoint[])[];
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
