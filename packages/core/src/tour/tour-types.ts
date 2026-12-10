/**
 * The canonical tour (plan, section 13, "Canonical format"): what the
 * library stores, what a `.xtour` package carries as `tour.json`, and what
 * every export (FMS, later `.lnmpln`, GPX, briefing) is made from.
 *
 * A tour keeps its route figures (legs, alternates, totals, warnings) as
 * they were worked out, with the settings they were worked out against, so
 * an edit or an import recalculates them by the same rule (route-builder.ts).
 */
import type { AircraftClass, AircraftClassId } from '../generator/generator.constants';
import type { HybridSection } from '../generator/hybrid';
import type { TourAircraftPerformance } from '../aircraft/runway-need';
import type {
  GeneratorRequest,
  RouteLeg,
  RouteWarning,
  ScoreBreakdown,
} from '../generator/generator-types';
import type { LegProgress } from '../flight/flight-types';
import type { GeoBox } from '../sights/leg-sights';
import type { IfrRoute } from '../navdata/navdata-types';
import type {
  CoverMediaType,
  DiversionCredit,
  FlightRules,
  LegOrder,
  StopOrigin,
  StopRole,
  TourSource,
  TourStatus,
  TourType,
  TourFormat,
  WaypointAction,
} from './tour.constants';

export interface TourStop {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  /** From apt.dat; null when not known (an import that did not resolve). */
  readonly elevationFeet: number | null;
  readonly isoCountry: string | null;
  readonly role: StopRole;
  readonly origin: StopOrigin;
  /** Ferry flights: fuel stop, night stop, customs… (reserved; null in M5). */
  readonly classification: string | null;
  /** Not in X-Plane's airports: kept where the imported plan puts it, to be added. */
  readonly notInXPlane?: true;
}

/** A point to pass on a leg, or an airport for a touch and go or a low pass. */
export interface TourWaypoint {
  readonly ident: string | null;
  readonly name: string | null;
  readonly latitude: number;
  readonly longitude: number;
  /** Pass within this radius, nautical miles (not used with an action). */
  readonly radiusNm: number | null;
  /**
   * What to do at this airport on the way: a touch and go or a low pass;
   * the leg goes on to its destination. Absent: a point to pass.
   */
  readonly action?: WaypointAction;
  /** The airport's field elevation, feet: how low a low pass is. */
  readonly elevationFeet?: number;
}

/** Rules of one leg; they override the tour's (reserved beyond the MVP). */
export interface LegRules {
  readonly altitudeBand?: { readonly minFeet: number | null; readonly maxFeet: number | null };
  readonly speedLimit?: { readonly maxKts: number; readonly belowFeet: number };
  readonly departureWindow?: { readonly from: string; readonly to: string };
  readonly timeLimitMinutes?: number;
  readonly maxTouchdownFpm?: number;
  readonly routeString?: string;
  readonly diversion?: DiversionRule;
}

export interface TourLeg extends RouteLeg {
  readonly waypoints: readonly TourWaypoint[];
  readonly rules: LegRules | null;
  /** The leg's briefing, Markdown by language code (section 9). */
  readonly booklet: Readonly<Record<string, string>> | null;
  /**
   * The IFR route from X-Plane's navdata (section 22): SID, airways,
   * STAR and approach. Absent: the leg is planned direct.
   */
  readonly ifr?: IfrRoute;
  /**
   * A positioning leg of an airline tour: flown to reach the next route,
   * not one of the airline's routes (section 22.1).
   */
  readonly positioning?: boolean;
  /** The timetable flight the leg flies, as printed (section 22.1, slice 5). */
  readonly timetable?: TimetableFlight;
}

/** A timetable line as printed, kept on the leg that flies it. */
export interface TimetableFlight {
  readonly flightNumber: string | null;
  readonly days: string | null;
  readonly departs: string | null;
  readonly arrives: string | null;
  readonly fare: string | null;
  /** The aircraft type as printed; absent in tours made before it was kept. */
  readonly aircraft?: string | null;
  /** The timetable's currency ("rub."); null: not printed. */
  readonly currency: string | null;
}

export interface DiversionRule {
  readonly allowed: boolean;
  readonly credit: DiversionCredit;
}

/** What counts as a valid flight (section 13, "Tour rules (IVAO-style)"). */
export interface TourRules {
  readonly legOrder: LegOrder;
  /** Landing must be a full stop at the destination (always on in the MVP). */
  readonly fullStop: true;
  readonly diversion: DiversionRule;
  readonly teleportDetection: boolean;
  readonly flightRules: FlightRules;
  /** Reserved: validity window, allowed aircraft. */
  readonly validity: { readonly from: string | null; readonly to: string | null } | null;
  readonly allowedAircraft: {
    readonly categories: readonly string[];
    readonly icaoTypes: readonly string[];
    readonly maxMtowKg: number | null;
  } | null;
  /**
   * Clear customs at the border: a leg into another country (both not in
   * Schengen) leaves from and lands at an airport of entry (customs.ts).
   * Absent in older tours: off.
   */
  readonly customs?: boolean | undefined;
}

/** What a route is recalculated against after an edit. */
export interface TourSettings {
  readonly avoidHubs: boolean;
  readonly allowClosed: boolean;
  readonly allowMilitary: boolean;
  /** ISO alpha-2; empty: any country (for alternates). */
  readonly countries: readonly string[];
  readonly legMinNm: number;
  readonly legMaxNm: number;
}

export interface TourProvenance {
  /** Application and version that made or last changed the tour. */
  readonly application: string;
  readonly sources: readonly string[];
  readonly method: string | null;
  readonly at: string;
}

export interface TourProgress {
  readonly status: TourStatus;
  /** Leg indexes completed (a diversion included); derived from `legs`. */
  readonly completedLegs: readonly number[];
  /** Each flown leg's best result (M7). */
  readonly legs: readonly LegProgress[];
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}

/**
 * A free-licence photo for the tour from Wikimedia Commons. Only its address
 * and credit are kept: the page loads it online.
 */
/** The author's test flights (plan, section 13): apart from the progress. */
export interface TestFlight {
  readonly startedAt: string;
  /** One result per leg, the last flight of it. */
  readonly legs: readonly LegProgress[];
}

export interface TourPicture {
  /** A thumbnail about 960 px wide. */
  readonly imageUrl: string;
  /** The file's page on Commons: author, licence, full size. */
  readonly pageUrl: string;
  readonly title: string;
  /** Plain text; null when Commons names none. */
  readonly author: string | null;
  /** "CC BY-SA 4.0", "Public domain"… */
  readonly license: string;
  readonly licenseUrl: string | null;
  /** The airport the photo was found for. */
  readonly near: string;
  readonly retrievedAt: string;
}

/**
 * Where a tour imported from someone else's work came from: the page it
 * was published on, its author and the terms it was shared under. The
 * tour names them wherever it is shown, and a package keeps them.
 */
export interface TourOrigin {
  /** The site or publication, such as "flightsim.to". */
  readonly site: string;
  /** The page of the original. */
  readonly url: string;
  /** The original's title there. */
  readonly title: string;
  readonly author: string;
  readonly authorUrl: string | null;
  /** "CC BY-SA 4.0", or the site's terms, in plain text. */
  readonly license: string;
  /** The original's version, as its author numbered it. */
  readonly version: string | null;
  readonly retrievedAt: string;
}

/** The author's own cover image; the file is kept apart from the tour. */
export interface TourCover {
  readonly mediaType: CoverMediaType;
  /** Changes with the image (the start of its SHA-256), so pages load the new one. */
  readonly version: string;
  /** Who made the image and under which licence; '' when the author made it. */
  readonly credit: string;
}

/** The author's briefing in one language: a title and Markdown text. */
export interface TourBriefing {
  /** The tour's name in this language; '' keeps the tour name. */
  readonly title: string;
  /** Markdown: headings, paragraphs, lists, emphasis, links (no HTML). */
  readonly text: string;
}

/**
 * Scenery the author recommends or requires for the tour (plan, section
 * 12, "recommended scenery"): a link to where it is had, never the files.
 */
export interface TourScenery {
  readonly name: string;
  /** Its page: the Scenery Gateway, the forum's download, a shop. */
  readonly url: string;
  /** The airport it is for; null: a region, a mesh, a library. */
  readonly ident: string | null;
  /** Bought rather than free. */
  readonly payware: boolean;
  /** The tour is not flown as meant without it; false: recommended. */
  readonly required: boolean;
}

export interface Tour {
  readonly schemaVersion: typeof TourFormat.schemaVersion;
  /** UUID; stays the same across edits and versions. */
  readonly id: string;
  /** Semantic version: a newer one replaces the older in the library. */
  readonly version: string;
  readonly name: string;
  readonly description: string;
  readonly type: TourType;
  readonly tags: readonly string[];
  readonly favorite: boolean;
  readonly author: { readonly name: string | null; readonly source: TourSource };
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly aircraft: {
    readonly classId: AircraftClassId;
    /** The class as it was when the tour was made. */
    readonly profile: AircraftClass;
    /**
     * The pilot's aircraft from Little Navmap: runways are checked against
     * it, and its cruise speed times the legs. Absent: runways are not checked.
     */
    readonly performance?: TourAircraftPerformance | undefined;
  };
  /** Planned departure of the first leg, ISO 8601 UTC. */
  readonly plannedAt: string;
  readonly settings: TourSettings;
  /** Present when the tour started from the generator. */
  readonly generation: {
    readonly request: GeneratorRequest;
    /** 1 is the first candidate of the request. */
    readonly rank: number;
    /** The route was changed after it was generated. */
    readonly edited: boolean;
    /** A hybrid: the pieces of the candidates it was joined from. */
    readonly hybrid?: readonly HybridSection[] | undefined;
    /** The other runs a hybrid's pieces came from: run 1 is the first. */
    readonly hybridRequests?: readonly GeneratorRequest[] | undefined;
  } | null;
  /** Ordered; a loop ends with its departure again (role "return"). */
  readonly stops: readonly TourStop[];
  readonly legs: readonly TourLeg[];
  readonly rules: TourRules;
  /** Reserved (section 9). */
  readonly sideLoops: readonly unknown[];
  /**
   * Event Destination tours (event.ts): the event flown to; the dates are
   * absent in tours made before they were kept.
   */
  readonly event: {
    readonly name: string;
    readonly url: string | null;
    readonly startDate?: string | undefined;
    readonly endDate?: string | undefined;
    /** The year's arrival procedure, a link (TourEvent). */
    readonly arrivalUrl?: string | undefined;
  } | null;
  readonly totals: {
    readonly totalNm: number;
    readonly flightMinutes: number;
    readonly days: number;
  };
  readonly score: ScoreBreakdown | null;
  readonly warnings: readonly RouteWarning[];
  readonly provenance: TourProvenance;
  readonly progress: TourProgress;
  /** Not looked for yet when absent; null when none was found. */
  readonly picture?: TourPicture | null | undefined;
  /** The author's cover image; absent or null: none (the photo is used). */
  readonly cover?: TourCover | null | undefined;
  /** The original this tour was imported from; absent: the tour's own. */
  readonly origin?: TourOrigin | undefined;
  /**
   * The folder of flight plans the tour was made of: only to know the tour
   * again when the folder is imported once more. Not watched.
   */
  readonly sourceFolder?: string | undefined;
  /** Briefings by language code ("en", "uk"); absent in older tours. */
  readonly briefings?: Readonly<Record<string, TourBriefing>> | undefined;
  /** Scenery the author recommends or requires; absent in older tours. */
  readonly scenery?: readonly TourScenery[] | undefined;
  /** The author's test flights; never in a package. */
  readonly testFly?: TestFlight | null | undefined;
  /**
   * False: made in bulk (a tour series) and not looked over by its author
   * yet (plan, section 13). Absent or true: reviewed.
   */
  readonly reviewed?: boolean | undefined;
}

/** The short form the library lists. */
export interface TourSummary {
  readonly id: string;
  readonly name: string;
  readonly type: TourType;
  readonly tags: readonly string[];
  readonly favorite: boolean;
  readonly status: TourStatus;
  readonly aircraftClass: AircraftClassId;
  readonly route: readonly string[];
  /** ISO alpha-2 countries of the stops, in flying order, each once. */
  readonly countries: readonly string[];
  readonly totalNm: number;
  readonly days: number;
  readonly legs: number;
  readonly updatedAt: string;
  readonly picture?: TourPicture | null | undefined;
  readonly cover?: TourCover | undefined;
  /** The tour's name by language code, where the author gave one. */
  readonly titles?: Readonly<Record<string, string>> | undefined;
  /** Present (false) only for a generated tour not reviewed yet. */
  readonly reviewed?: false | undefined;
  /** Where an imported tour comes from: the list tells them from the pilot's own. */
  readonly origin?: { readonly site: string; readonly author: string } | undefined;
  /** Legs flown so far (a diversion counted); absent in older summaries. */
  readonly legsFlown?: number | undefined;
  /** The folder of plans the tour was made of (Tour.sourceFolder). */
  readonly sourceFolder?: string | undefined;
  /** The box round its airports, degrees: the list can keep the tours in the map's view. */
  readonly area?: GeoBox | undefined;
  /** A tour in progress: the first leg not flown yet. */
  readonly nextLeg?:
    { readonly index: number; readonly from: string; readonly to: string } | undefined;
}
