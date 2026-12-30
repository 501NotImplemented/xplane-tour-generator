/**
 * The Country Grand Tour (plan, section 3.10): every airport of an area
 * that matches the filters, split into stages. Each stage is an ordinary
 * tour of the library; the grand tour keeps the area, the filter and the
 * ordered stages, and works out the progress from the airports visited.
 */
import type { AirlineTourStyle } from '../airline/airline-tour';
import type { FolderScenery } from '../airports/scenery-folder';
import type { AircraftClassId } from '../generator/generator.constants';
import type { GrandStageBy, GrandTargetStatus, GrandTourFormat } from './grand-tour.constants';

/** What the pilot asks for. */
export interface GrandTourRequest {
  /** ISO 3166-1 alpha-2; may be empty when `polygon` gives the area. */
  readonly countries: readonly string[];
  /** ISO 3166-2 codes (OurAirports' `iso_region`); empty: the whole countries. */
  readonly regions: readonly string[];
  readonly aircraftClass: AircraftClassId;
  /** The home base: where the first stage starts. */
  readonly start: string;
  /** The last stage ends back at the start. */
  readonly returnHome: boolean;
  /**
   * Legs per stage; with `stageBy` hours or region, the most legs a stage
   * may have.
   */
  readonly stageLegs: number;
  /** How stages are cut; absent (older grand tours): every `stageLegs` legs. */
  readonly stageBy?: GrandStageBy | undefined;
  /** Flying hours per stage, with `stageBy` hours. */
  readonly stageHours?: number | undefined;
  /**
   * An area drawn by the pilot: corners as [longitude, latitude], the ring
   * closing by itself. With countries too, an airport must be in both.
   */
  readonly polygon?: readonly (readonly [number, number])[] | undefined;
  /** Airports already visited are left out of the targets. */
  readonly skipVisited: boolean;
  /** Only airports with a custom scenery pack installed. */
  readonly onlyInstalledScenery: boolean;
  /**
   * Airports whose scenery waits in a scenery folder. `only`: nothing but
   * them (with `onlyInstalledScenery`, either kind); `prefer`: the ones
   * X-Plane does not have yet are targets as well; absent or `ignore`: the
   * area's airports as X-Plane has them.
   */
  readonly folderScenery?: FolderScenery | undefined;
  readonly avoidHubs: boolean;
  readonly allowClosed: boolean;
  readonly allowMilitary: boolean;
  /**
   * Border legs leave from and land at airports of entry (customs.ts):
   * one is put in as a stop where a target is not.
   */
  readonly clearCustoms?: boolean | undefined;
}

/** One stop of the planned route. */
export interface GrandRouteStop {
  readonly ident: string;
  /** A stop on the way between two targets that are too far apart. */
  readonly connector: boolean;
  /** An airport of entry put in for border control (also a connector). */
  readonly customs?: boolean | undefined;
  /** An airline tour: the leg that lands here is a positioning leg, not a route. */
  readonly positioning?: boolean | undefined;
}

export interface GrandStagePlan {
  /** The stage's airports in order, its start included. */
  readonly stops: readonly GrandRouteStop[];
  readonly distanceNm: number;
  /** The part's own aircraft (an airline tour by its fleet); absent: the request's. */
  readonly aircraftClass?: AircraftClassId | undefined;
}

/** What planning gives: shown before anything is saved. */
export interface GrandTourPlan {
  /** Every airport of the area by the filter, visited ones included. */
  readonly area: readonly string[];
  /** The airports this plan flies to (not visited, reachable). */
  readonly targets: readonly string[];
  /** Targets left out because they were visited already. */
  readonly skippedVisited: number;
  /** Targets no connecting stops reach within the aircraft's leg length. */
  readonly unreachable: readonly string[];
  readonly stages: readonly GrandStagePlan[];
  readonly legs: number;
  readonly connectors: number;
  /** Of the connectors, the airports of entry put in for border control. */
  readonly customsStops: number;
  readonly distanceNm: number;
  /** At the class's cruise speed, without taxi or climb. */
  readonly flightMinutes: number;
  /** Target airports by region code, for the area's overview. */
  readonly regions: readonly {
    readonly code: string;
    /** The region's name (OurAirports), when known. */
    readonly name?: string | undefined;
    readonly count: number;
  }[];
}

export interface GrandStage {
  readonly number: number;
  /** The stage's tour in the library. */
  readonly tourId: string;
  readonly idents: readonly string[];
}

/** The airline network an airline grand tour flies (plan, section 22.1). */
export interface GrandTourAirline {
  readonly code: string;
  readonly name: string;
  /** The routes picked to fly, each an airport pair. */
  readonly routes: readonly (readonly [string, string])[];
  /** How they are flown; absent: one chain. */
  readonly style?: AirlineTourStyle | undefined;
  /** Out-and-backs: the hub every leg leaves from or returns to. */
  readonly hub?: string | undefined;
  /**
   * Flown as the airline's fleet: each route's aircraft, in the order of
   * `routes`, so planning again keeps them; absent: one class for all.
   */
  readonly fleetClasses?: readonly AircraftClassId[] | undefined;
  /**
   * Where the pilot's own routes come from, such as a timetable they read
   * from a scan: "Aerosvit timetable, summer 1998".
   */
  readonly source?: string | undefined;
}

/** The stored grand tour (`grand-tours/<id>.json`). */
export interface GrandTour {
  readonly format: typeof GrandTourFormat.name;
  readonly formatVersion: number;
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly request: GrandTourRequest;
  /** Every airport of the area by the filter when last planned, visited ones included. */
  readonly targets: readonly string[];
  readonly unreachable: readonly string[];
  readonly stages: readonly GrandStage[];
  /** How many times the unflown stages were planned again. */
  readonly replans: number;
  /** An airline network tour; absent: a tour of an area's airports. */
  readonly airline?: GrandTourAirline | undefined;
  /**
   * A route someone else laid out (a community tour round the world, flown
   * in stages): it is flown as it is and never planned again.
   */
  readonly authored?: GrandTourAuthored | undefined;
  /**
   * Tours made from a series template: each part is one tour of the
   * series, flown in any order; more are added from the same template.
   */
  readonly series?: { readonly id: string } | undefined;
}

/** Where an authored grand tour's route comes from. */
export interface GrandTourAuthored {
  /** Its title and author as the source gives them. */
  readonly source: string;
  /** Its page, when it has one. */
  readonly url?: string | undefined;
}

export interface GrandTarget {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly region: string | null;
  readonly status: GrandTargetStatus;
}
