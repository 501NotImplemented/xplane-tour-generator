/**
 * The application API (plan, section 15: `packages/api`; milestone M4): the
 * operations the UI server, the CLI and the MCP server share. Inputs are
 * already checked against the schemas of api-inputs.ts; every result says
 * where its data comes from.
 *
 * Saving does not take a route from the caller: it takes the request and
 * the rank, and makes the candidate again (the generator is deterministic
 * for a seed and a time). A saved route is therefore always one the engine
 * produced, never one a client edited or invented. Edits (M5) name
 * airports; every figure of the edited route is worked out here again.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import {
  airportsInXPlane,
  FolderScenery,
  needsInstall,
  type SceneryFolderReport,
  type SceneryToInstall,
  matchLogbook,
  planFolderGroups,
  type LogbookEntry,
  type PlanFolderGroup,
  runwayFit,
  tourAircraftPerformance,
  airportNotInXPlane,
  type TourAircraftPerformance,
  AircraftClasses,
  candidateWeather,
  type CandidateWeather,
  type PilotStatistics,
  CyclingEditions,
  CyclingRaceNames,
  planCyclingEdition,
  pathDistanceNm,
  CoursePointKind,
  RaceFormat,
  raceFormat,
  type CyclingClimb,
  raceWeeks,
  townFromAirport,
  type CyclingPlace,
  type CyclingLeg,
  type HighPass,
  stageTitle,
  type CyclingEdition,
  type CyclingPlan,
  type CyclingRace,
  type CyclingStage,
  type TourAward,
  withNewAwards,
  type MetarReports,
  type TafReports,
  WarningCode,
  FerryBriefingKey,
  FerryError,
  ferryBriefing,
  ferryBriefingMarkdown,
  fillText,
  planFerry,
  type FerryPlan,
  type FerryPlanView,
  type FerryEnd,
  Application,
  BuiltInLocales,
  CoverFormat,
  GeneratorLimit,
  TourEditError,
  TourEditKind,
  alternatesNear,
  applyEditsWithOrigins,
  droppedResults as countDroppedResults,
  legOrigins,
  buildRoute,
  type GeoPoint,
  type FieldFood,
  canBeAlternate,
  catalogPackagePath,
  checkTour,
  editableIdents,
  fileSlug,
  generateRoutes,
  generatorContext,
  hybridAirports,
  HybridError,
  sectionRun,
  type GeneratorRequest,
  type HybridPreview,
  type PilotHistory,
  type RouteWarning,
  type TestPreset,
  TestPresets,
  isLoopType,
  magneticVariation,
  rerouteTour,
  keepProgress,
  reversedLegExtras,
  reversedRoute,
  withoutTestFlight,
  TourFormat,
  routeContext,
  tourFms,
  type IcaoCodeOf,
  tourFromCandidate,
  tourLnmpln,
  airportFmsCode,
  fmsPlanName,
  sameFmsPlan,
  legVia,
  type RouteStrip,
  parsePlanFile,
  splitAtAirports,
  AirportMatchRadiusNm,
  greatCircleDistanceNm,
  badgeLevelKey,
  islandAt,
  type Island,
  factsOfFlight,
  factsOfLogbook,
  pilotBadges,
  type BadgeItem,
  type BadgesResponse,
  type FlightFacts,
  type FlightRecord,
  type FlightSummary,
  seedFromText,
  surpriseRoutes,
  hamburgerRequest,
  type SurpriseRequest,
  type ScoreWeights,
  isUnnamedWaypoint,
  namedWaypoints,
  planWaypoints,
  uniqueWaypoints,
  waypointKey,
  type NearbyPlace,
  defaultRules,
  FlightRules,
  ivaoFlightPlan,
  ivaoFlightPlanLink,
  type IvaoFlightPlan,
  LnmplnError,
  type LnmplnPlan,
  TourSource,
  TourStatus,
  TourType,
  userChosen,
  type Alternate,
  type AirportDetail,
  type AirportSearchFilters,
  type AirportSummary,
  type CheckFinding,
  type CoverMediaType,
  type GeneratorAirport,
  type GeneratorResult,
  type Tour,
  type TourStop,
  type TourWaypoint,
  type TourPicture,
  type TourProvenance,
  GrandStageBy,
  LegOutcome,
  GrandTourError,
  GrandTourFormat,
  GrandTourLimit,
  AircraftClassId,
  planSeries,
  seriesSubmissionText,
  SeriesError,
  SeriesErrorCode,
  SeriesFormat,
  SeriesLimit,
  RouteTopology,
  TourLimit,
  grandTourProgress,
  grandTourTargets,
  planGrandTour,
  stageVisits,
  type AircraftClass,
  type GrandStage,
  type GrandStagePlan,
  type GrandTour,
  type GrandTourAirline,
  type GrandTourPlan,
  type GrandTourRequest,
  type GrandTourView,
  type Series,
  type SeriesEntry,
  type SeriesTemplate,
  type LegRules,
  sharedLegRules,
  EventCatalog,
  sortedEvents,
  VrsSource,
  OpenFlightsSource,
  AirlineRouteAdditions,
  ScheduleSource,
  OpenSkySource,
  wikidataHubsOf,
  mergeAirlineLists,
  flightAirlineCode,
  builtInBoard,
  type BuiltInBoard,
  parseDays,
  AirlineListSource,
  type AirlineSources,
  type MergedAirline,
  AirlineSort,
  sortAirlines,
  ScheduleImportStage,
  type ScheduleImportProgress,
  englishCountryName,
  englishNameOfCountryCode,
  scheduleNetworkFlights,
  scheduleTimetableLines,
  airlineFacts,
  airlineHubs,
  airlinePairs,
  airlineRouteProgress,
  airlineTourStages,
  busiestAirport,
  hubOutAndBacks,
  AirlineTourStyle,
  chainAirlineRoutes,
  type AirlineChainStop,
  airlineRoutes,
  routeFleetClass,
  type Airline,
  type AirlineFlight,
  type AirlineRoute,
  upcomingEvents,
  type CatalogEvent,
  daysLate,
  shiftDays,
  withSharedLegRules,
  type SeriesTourRef,
  type TourRules,
  missingPerformance,
  parseLnmPerf,
  LnmPerfError,
  type AircraftPerformance,
  type AircraftProfile,
  type RequiredPerformance,
  checkTimetable,
  isBuiltInTimetable,
  timetableRoutes,
  timetableSchedule,
  flightLines,
  TimeBasis,
  TimetableFormat,
  type Timetable,
  type TimetableFinding,
  type TimetableLine,
  type SightIndex,
} from '@xtour/core';
import type { AirportSource } from './airport-source';
import type { AircraftProfileLibrary } from './aircraft-profile-library';
import type { AwardLibrary } from './award-library';
import type { BadgeStore } from './badge-store';
import {
  TimetableLimit,
  type ImportTimetableInput,
  type TimetableLibrary,
} from './timetable-library';
import type {
  ImportLnmPerfInput,
  SaveAircraftProfileInput,
  AircraftProfileIdInput,
  MarkBadgesSeenInput,
} from './api-inputs';
import type { MetarAirport } from './metar';
import type { TerrainLeg } from './route-terrain';
import type { CyclingTourInput, ImportPlanFolderInput, PreviewPlanFolderInput } from './api-inputs';
import {
  flownPlans,
  planFolderTour,
  readPlanFolder,
  type PlanFolderPreview,
} from './plan-folder-import';
import {
  toGeneratorRequest,
  type CopyTourInput,
  type ReverseTourInput,
  type EditTourInput,
  type FindTourPictureInput,
  type GenerateCandidatesInput,
  type GetAirportInput,
  type GetAlternatesInput,
  type PlanFerryInput,
  type CheckWeatherInput,
  type SaveFerryInput,
  type SurpriseInput,
  type HamburgerInput,
  type FieldFoodInput,
  type ImportLnmplnInput,
  type LegInput,
  type ListToursInput,
  type SaveTourInput,
  type ComposeHybridInput,
  type SaveHybridTourInput,
  type SearchAirportsInput,
  type TourIdInput,
  type PlanIfrRoutesInput,
  type UpdateTourInput,
  type CreateGrandTourInput,
  type GrandTourIdInput,
  type GrandTourRequestInput,
  type ReplanGrandTourInput,
  type AddToSeriesInput,
  type ApplySeriesRulesInput,
  type AddEventInput,
  type PlanFlyInInput,
  type SearchAirlinesInput,
  type AirlineNetworkInput,
  type AirlineTourInput,
  type RefreshAirlinesInput,
  type ImportSchedulesInput,
  type EventIdInput,
  type CreateSeriesInput,
  type MoreSeriesInput,
  type PreviewSeriesInput,
  type SeriesIdInput,
  type SeriesTemplateInput,
} from './api-inputs';
import { AirlineBrowseRank, ApiLimit } from './api.constants';
import { calculatedRoutes, ProvenanceKind, sourcedAirports, type Provenance } from './provenance';
import { cleanText } from './tour-schema';
import type { TourLibrary, TourListing } from './tour-library';
import type { GrandTourLibrary, GrandTourListEntry } from './grand-tour-library';
import type { SeriesLibrary, SeriesSummary } from './series-library';
import {
  instrumentPool,
  withIfrRoutes,
  withoutIfrRoutes,
  type NavdataSource,
} from './navdata-source';
import { coverPackageName, readPackage, writePackage } from './tour-package';
import { NoAirlineRoutesError, type AirlineData } from './airline-data';
import {
  NoSchedulesError,
  ScheduleKind,
  type KnownAirline,
  type ScheduleData,
} from './schedule-data';
import { MaxOwnEvents, type EventLibrary } from './event-library';
import { readGrandTourPackage, writeGrandTourPackage } from './grand-tour-package';
import { coverMediaType, coverVersion } from './tour-cover';
import type { PicturePlace } from './wikimedia-picture';

/** Decimals of a position in messages: about 10 m. */
/** An IVAO plan has room for two alternates. */
const IvaoAlternates = 2;
const PositionDecimals = 4;
/** An export waits this long at most for the ground under its legs. */
const GroundLookupMs = 20_000;
/** A race week's part starts a week after the one before. */
const WeekMs = 604_800_000;

export const ApiErrorCode = {
  notFound: 'not-found',
  /** The airport exists but is no land airport the generator can use. */
  notUsable: 'not-usable',
  noSuchCandidate: 'no-such-candidate',
  noTourStore: 'no-tour-store',
  noSuchTour: 'no-such-tour',
  badEdit: 'bad-edit',
  /** X-Plane's folder is not known, so there is nowhere to put FMS plans. */
  noFmsFolder: 'no-fms-folder',
  /** Not a JPEG, PNG or WebP image, or too large. */
  badCover: 'bad-cover',
  noCover: 'no-cover',
  /** A file is not a Little Navmap plan from airport to airport. */
  badPlan: 'bad-plan',
  noSuchLeg: 'no-such-leg',
  /** Little Navmap's plan folder is not known here. */
  noLittleNavmap: 'no-little-navmap',
  /** No airport matches the grand tour's area and filter, or too many do. */
  badGrandTour: 'bad-grand-tour',
  noSuchGrandTour: 'no-such-grand-tour',
  /** An event tour without the event airport as its destination. */
  badEvent: 'bad-event',
  /** A series template without an area, or tour indexes not previewed. */
  badSeries: 'bad-series',
  noSuchSeries: 'no-such-series',
  /** Hybrid pieces that are not in the candidates. */
  badHybrid: 'bad-hybrid',
  /** X-Plane's navdata (earth_awy.dat, CIFP) was not found. */
  noNavdata: 'no-navdata',
  /** Airline data is not here and could not be downloaded, or the airline has no routes. */
  noAirlineData: 'no-airline-data',
  /** The data has no routes for this airline. */
  noAirlineRoutes: 'no-airline-routes',
  /** Not a Little Navmap performance file. */
  badPerformance: 'bad-performance',
  /** The file holds no airline schedules the app can read. */
  noSchedules: 'no-schedules',
} as const;
export type ApiErrorCode = (typeof ApiErrorCode)[keyof typeof ApiErrorCode];

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface TourApiOptions {
  readonly airports: AirportSource;
  /**
   * The shipped well-known sights (data/areas/sights.json.gz), for requests
   * that prefer routes past sights; absent: such requests score without them.
   */
  readonly sights?: () => SightIndex | undefined;
  /** Absent: the tour operations are not offered (for example in read-only use). */
  readonly tours?: TourLibrary;
  /** X-Plane's `Output/FMS plans` folder, when X-Plane is known. */
  readonly fmsFolder?: () => string | undefined;
  readonly now?: () => Date;
  readonly drawSeed?: () => number;
  readonly newId?: () => string;
  /** Looks for a tour picture online (Wikimedia); absent: tours get none. */
  readonly findPicture?: (
    places: readonly PicturePlace[],
    avoid: readonly string[],
  ) => Promise<TourPicture | null>;
  /** The languages the application speaks, for the check before publishing. */
  readonly languages?: () => readonly string[];
  /** Little Navmap's folder for flight plans. */
  readonly littleNavmapFolder?: () => Promise<string | undefined>;
  /** The aircraft performance Little Navmap has open; undefined when it has none. */
  readonly littleNavmapPerformance?: () => Promise<AircraftPerformance | undefined>;
  /** The ground under a leg; absent: plans are made from the airports' elevations alone. */
  readonly legTerrain?: (leg: TerrainLeg) => Promise<RouteStrip | null>;
  /** Opens a plan file in Little Navmap (the `.lnmpln` handler). */
  readonly openPlan?: (file: string) => void;
  /** Grand tours; absent: they are not offered. */
  readonly grandTours?: GrandTourLibrary;
  /** The pilot's own events; absent: only the built-in catalog. */
  readonly ownEvents?: EventLibrary;
  /** The pilot's aircraft performance profiles (ferry flights). */
  readonly aircraftProfiles?: AircraftProfileLibrary;
  /** Cycling race editions; absent: the ones the app ships. */
  readonly cyclingEditions?: readonly CyclingEdition[];
  /** The pilot's tour awards; absent: not offered. */
  readonly awards?: AwardLibrary;
  /** The pilot's timetables, read from pictures; absent: not offered. */
  readonly timetables?: TimetableLibrary;
  /** TAFs for airports (aviationweather.gov); absent: no weather check. */
  readonly tafs?: (airports: readonly MetarAirport[]) => Promise<TafReports>;
  /**
   * The nearest settlement's name to a point (Wikidata, on request): a VFR
   * leg's waypoints in an IVAO plan; absent or unanswered: coordinates.
   */
  readonly nearestSettlement?: (point: GeoPoint) => Promise<string | undefined>;
  /**
   * Named places at a point (Wikidata, on request), nearest first, to call
   * unnamed waypoints by; it fails without an answer. Absent: not offered.
   */
  readonly nearbyPlaces?: (point: GeoPoint) => Promise<readonly NearbyPlace[]>;
  /** Places to eat near a field (OpenStreetMap via Overpass, on request); absent: not offered. */
  readonly fieldFood?: (
    field: GeoPoint & { readonly ident: string },
    language: string,
  ) => Promise<FieldFood>;
  /** The latest METARs (online, asked only on request): IFR runways by the wind. */
  readonly metars?: (airports: readonly MetarAirport[]) => Promise<MetarReports>;
  /** The pilot's statistics from the logbook and the recorder; absent: not offered. */
  readonly pilotStatistics?: () => Promise<PilotStatistics>;
  /** Where the badges keep what they learned; absent: no badges. */
  readonly badges?: BadgeStore;
  /** The pilot's history for the badges: logbook lines, recorded flights, and a flight's record. */
  readonly flightHistory?: () => Promise<FlightHistory>;
  /** Small islands for the badges; absent: no island badges. */
  readonly islands?: () => Promise<readonly Island[]>;
  /** The pilot's time zone for the badges' real-world days; absent: this computer's. */
  readonly timeZone?: string;
  /**
   * The app's texts, for the briefing a saved ferry tour keeps in each
   * language; absent: the tour is saved without one.
   */
  readonly ferryText?: {
    readonly locales: () => readonly string[];
    readonly text: (locale: string, key: string) => string;
  };
  /** Airline routes data, downloaded on request (section 22.1). */
  readonly airlineData?: AirlineData;
  /** The pilot's own airline schedules, read from a file; absent: not offered. */
  readonly scheduleData?: ScheduleData;
  /** Told how far reading the schedules got, to show the pilot. */
  readonly onScheduleProgress?: (progress: ScheduleImportProgress) => void;
  /** Airports visited by the logbook and the recorder; absent: only the stages count. */
  readonly visited?: () => Promise<readonly string[]>;
  /**
   * Airport pairs flown by the logbook and the recorder (airline route
   * progress); absent: the pilot history's, else only the stages count.
   */
  readonly flown?: () => Promise<readonly (readonly [string, string])[]>;
  /** Tour series; absent: they are not offered. */
  readonly series?: SeriesLibrary;
  /** X-Plane's navdata for IFR routes (section 22); absent: legs stay direct. */
  readonly navdata?: NavdataSource;
  /**
   * The user's score weights (settings), for a request that brings none;
   * absent or undefined: balanced.
   */
  readonly scoreWeights?: () => ScoreWeights | undefined;
  /** Visited airports and the last landing (X-Plane's logbook, the recorder); absent: none known. */
  readonly pilotHistory?: () => Promise<PilotHistory>;
  /** The logbooks' lines (X-Plane's, Little Navmap's), oldest first: legs flown before a tour was imported. */
  readonly logbookEntries?: () => Promise<readonly LogbookEntry[]>;
  /** The name of an ISO 3166-2 region (OurAirports), to label a grand tour's regions. */
  readonly regionName?: (code: string) => string | undefined;
}

export type HybridResult = HybridPreview & WithProvenance;

/** The pilot's record for planning: where they have been, from X-Plane's logbook and the recorder. */
export interface LogbookStats extends WithProvenance {
  readonly visitedCount: number;
  /** Idents, sorted. */
  readonly visited: readonly string[];
  readonly lastLanding: PilotHistory['lastLanding'];
  /** Flight lines in X-Plane's logbooks. */
  readonly logbookFlights: number;
}

/** A saved tour's route warnings, as its route was last worked out. */
export interface RouteWarningsResult {
  readonly id: string;
  readonly name: string;
  readonly legs: number;
  readonly warnings: readonly RouteWarning[];
}

export interface WithProvenance {
  readonly provenance: Provenance;
}

export interface SearchAirportsResult extends WithProvenance {
  readonly airports: readonly AirportSummary[];
}

export interface GetAirportResult extends WithProvenance {
  readonly airport: AirportDetail;
}

export type GenerateCandidatesResult = GeneratorResult &
  WithProvenance & {
    /** Scenery of the routes' airports that waits in a scenery folder, not installed. */
    readonly sceneryToInstall?: readonly SceneryToInstall[];
  };

export interface GetAlternatesResult extends WithProvenance {
  readonly ident: string;
  readonly radiusNm: number;
  /** Magnetic variation at the airport, degrees east. */
  readonly variation: number;
  readonly alternates: readonly Alternate[];
}

/** A ferry plan as the API answers it. */
export interface PlanFerryResult extends FerryPlanView, WithProvenance {}

/** Where airline routes come from, shown with them. */
export interface AirlineSourceInfo {
  readonly name: string;
  readonly site: string;
  readonly license: string;
  /** What the data is and is not. */
  readonly caveat: string;
  /** OpenFlights' historic routes (2014), not current ones. */
  readonly historic: boolean;
  /** The pilot's own schedules file (Random Flight Database or OpenSky's flight lists). */
  readonly schedules?: boolean;
  /** Which kind of file the schedules were read from. */
  readonly scheduleKind?: ScheduleKind;
}

const ScheduleSourceCaveat =
  "From the pilot's own Random Flight Database file, kept on this computer only: flights with their weekdays and departure times, taken as local time; how current they are depends on the file.";
const OpenSkySourceCaveat =
  "Worked out on this computer from OpenSky Network's flight lists the pilot downloaded under OpenSky's terms (opensky-network.org): flights seen at least twice, on the weekdays seen, leaving at the UTC time they were most often first seen, near the real departure. Nothing is passed on.";

const HistoricSourceCaveat =
  'Historic: routes as of June 2014, of historical value only. Data from OpenFlights (openflights.org), ODbL 1.0.';

const AirlineSourceCaveat =
  'Flight numbers seen by the community with their airports; a route stays in with no date of when it was last flown, so old and charter routes may be listed.';

export interface AirlineSearchResult {
  /** When the airline list was downloaded; null before the first download. */
  readonly fetchedAt: string | null;
  readonly source: AirlineSourceInfo;
  /** How many the search found; at most a page of them is listed. */
  readonly total: number;
  readonly airlines: readonly ListedAirline[];
  /** The countries of the airlines the words find, with how many each: the country filter. */
  readonly countries: readonly { readonly country: string; readonly count: number }[];
  /** The merged list: when each source was downloaded or read; null: not yet. */
  readonly sourceDates?: {
    readonly current: string | null;
    readonly historic: string | null;
    readonly schedules: string | null;
    readonly scheduleKind?: ScheduleKind;
  };
}

/**
 * An airline in the list: its base and routes from its own routes once
 * downloaded, else from OpenFlights (as of 2014, `factsOf2014`).
 */
/** How the airline list is sorted: a column, its direction, and the alphabet. */
interface AirlineOrder {
  readonly sort: AirlineSort;
  readonly descending: boolean;
  readonly language: string;
  /** How many airlines the page holds at most. */
  readonly limit: number;
}
const UnsortedAirlines: AirlineOrder = {
  sort: AirlineSort.none,
  descending: false,
  language: 'en',
  limit: ApiLimit.maxAirlineResults,
};

export interface ListedAirline extends Airline {
  /** In the merged list: unique, and the airline's code in each source that has it. */
  readonly id?: string;
  readonly sources?: AirlineSources;
  readonly base?: string;
  readonly routes?: number;
  /** The base and routes are OpenFlights' of June 2014, not the airline's current ones. */
  readonly factsOf2014?: boolean;
  /** The airline has no routes in the data: its base is its hub on Wikidata. */
  readonly baseOfWikidata?: boolean;
  /** All its hubs on Wikidata, the base first, when the base is Wikidata's. */
  readonly hubs?: readonly string[];
}

/**
 * The airline's code in each source a tour draws on: the merged list's, or
 * the one source the older inputs name.
 */
function tourSources(
  input: Pick<AirlineTourInput, 'code' | 'historic' | 'schedules' | 'sources'>,
): AirlineSources {
  if (input.sources !== undefined) return input.sources;
  if (input.code === undefined) return {};
  const code = input.code.toUpperCase();
  if (input.schedules) return { schedules: code };
  return input.historic ? { historic: code } : { current: code };
}

/** A flight on a route as a schedule or a board gives it. */
export interface RouteDeparture {
  readonly from: string;
  readonly to: string;
  readonly flightNumber: string;
  /** 1 Monday … 7 Sunday; empty: not known. */
  readonly days: readonly number[];
  /** "HH:MM" as the source gives it. */
  readonly departs: string;
  /** The time is UTC (OpenSky, the boards that come with the app), not local. */
  readonly utc?: boolean;
  /** The board it is on: one that comes with the app, or the pilot's own by title. */
  readonly board?: BoardRef;
}

/** A board that comes with the app by airport and season, or the pilot's own by its title. */
export type BoardRef = BuiltInBoard | { readonly title: string };

/** Boards named in the data line of a network at most. */
const MaxBoardTitles = 3;

/** The same flight from several seasons' boards, once. */
function uniqueDepartures(flights: readonly RouteDeparture[]): RouteDeparture[] {
  const seen = new Map<string, RouteDeparture>();
  for (const flight of flights) {
    const key = `${flight.flightNumber}|${flight.from}|${flight.departs}|${flight.days.join('')}`;
    if (!seen.has(key)) seen.set(key, flight);
  }
  return [...seen.values()].sort(
    (a, b) => a.from.localeCompare(b.from) || a.departs.localeCompare(b.departs),
  );
}

export interface AirlineNetworkResult {
  readonly airline: Airline;
  /** Routes added to the data from another source (airline-route-additions). */
  readonly addedFrom?: { readonly title: string; readonly url: string; readonly license: string };
  readonly fetchedAt: string;
  readonly source: AirlineSourceInfo;
  readonly hubs: readonly string[];
  readonly hubsOnly: boolean;
  /** Routes in the data, before the hub filter. */
  readonly allRoutes: number;
  readonly routes: readonly (AirlineRoute & {
    /** The merged network: the sources that have the route. */
    readonly sources?: readonly AirlineListSource[];
    /** The flights the schedules and boards give it, each way, with days and time. */
    readonly departures?: readonly RouteDeparture[];
  })[];
  /** The merged network: each source's routes and when they were fetched. */
  readonly parts?: readonly {
    readonly source: AirlineListSource;
    readonly info: AirlineSourceInfo;
    readonly fetchedAt: string;
    /** The boards the routes come from, the latest first. */
    readonly boards?: readonly BoardRef[];
  }[];
  /** The merged network: 2014's routes are there to add (`with2014`). */
  readonly has2014?: boolean;
  /** The airports of the routes the database knows, to draw them. */
  readonly airports: readonly {
    readonly ident: string;
    readonly name: string;
    readonly latitude: number;
    readonly longitude: number;
  }[];
}

/** A fly-in group: the tours saved, and the bases that gave none. */
export interface FlyInResult {
  readonly tag: string;
  readonly tours: readonly {
    readonly base: string;
    readonly tourId: string;
    readonly name: string;
  }[];
  readonly failed: readonly { readonly base: string; readonly reason: string }[];
}

export interface TourResult {
  readonly tour: Tour;
  /** getTour: scenery in a scenery folder to install before flying the tour. */
  readonly sceneryToInstall?: readonly SceneryToInstall[];
}

export interface SceneryFoldersResult {
  readonly folders: readonly SceneryFolderReport[];
}

export interface EditTourResult extends TourResult {
  /** Flown legs whose results the edit dropped: legs it removed, split or joined. */
  readonly droppedResults: number;
}

export interface CheckTourResult {
  readonly id: string;
  /** Problems first, then notes; empty when nothing was found. */
  readonly findings: readonly CheckFinding[];
}

export interface RemoveTourResult {
  readonly id: string;
  /** Deleted tours are moved to the library's trash folder. */
  readonly movedToTrash: boolean;
}

/** Plans already read, one leg each, in the order flown; see TourApi.importPlans. */
export type ImportedPlans = Omit<ImportLnmplnInput, 'plans' | 'splitAtAirports'> & {
  readonly plans: readonly {
    readonly file: { readonly name: string };
    readonly plan: LnmplnPlan;
  }[];
  /** Mark the legs added between plans that do not join up as positioning legs. */
  readonly positioningGaps?: boolean | undefined;
  readonly description?: string | undefined;
  readonly sourceFolder?: string | undefined;
  /** An aircraft profile's runway needs and speeds, for the times and runway checks. */
  readonly performance?: TourAircraftPerformance | undefined;
};

/**
 * Where a plan goes in a folder: its name, or the first number after it
 * (-2, -3…) that is free or holds the same plan already.
 */
async function fmsPlanFile(folder: string, name: string, content: string): Promise<string> {
  const { name: base, ext } = path.parse(name);
  for (let number = 1; ; number += 1) {
    const file = path.join(folder, number === 1 ? name : `${base}-${number}${ext}`);
    try {
      if (sameFmsPlan(await readFile(file, 'utf8'), content)) return file;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return file;
      throw error;
    }
  }
}

/** Wikidata answers a few questions at a time. */
const PlaceLookupsAtOnce = 3;

export interface NameWaypointsResult extends TourResult {
  /** Points called by a place now. */
  readonly named: number;
  /** Points with a number only. */
  readonly numbered: number;
  readonly unanswered: number;
}

export interface ImportPlansResult {
  readonly tour: Tour;
  readonly warnings: readonly ImportWarning[];
}

export interface CyclingEditionSummary {
  readonly id: string;
  readonly race: CyclingRace;
  readonly raceName: string;
  readonly format: RaceFormat;
  readonly year: number;
  readonly stages: readonly {
    readonly number: number;
    readonly date: string;
    readonly start: string;
    readonly finish: string;
    readonly kind: string | null;
    readonly km: number | null;
    readonly climbs: readonly string[];
  }[];
  readonly restDays: readonly string[];
  readonly sources: CyclingEdition['sources'];
}

export interface CyclingPreviewAirport {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface CyclingTourPreview extends WithProvenance {
  readonly edition: string;
  readonly legs: readonly {
    readonly from: CyclingPreviewAirport;
    readonly to: CyclingPreviewAirport;
    /** null: a transfer between stages. */
    readonly stage: number | null;
    readonly title: string | null;
    readonly climbs: readonly {
      readonly name: string;
      readonly latitude: number;
      readonly longitude: number;
    }[];
    readonly distanceNm: number;
  }[];
  readonly skipped: CyclingPlan['skipped'];
  readonly circuits: readonly number[];
  /** Climbs higher than the aircraft class goes, with the clearance. */
  readonly highPasses: CyclingPlan['highPasses'];
}

/** What a point of the course is, in brackets after its name; nothing for an ungraded climb. */
function pointNote(climb: CyclingClimb): string {
  if (climb.kind !== undefined)
    return climb.kind === CoursePointKind.place ? '' : ` (${climb.kind})`;
  if (climb.category === 'summit') return ' (summit finish)';
  return climb.category === null ? '' : ` (category ${climb.category})`;
}

/** A leg's briefing: the stage, its kind and length, the climbs to pass. */
function stageBriefing(
  stage: CyclingStage,
  leg: CyclingLeg,
  format: RaceFormat,
  high: readonly HighPass[] = [],
  airports?: { readonly from: TourStop; readonly to: TourStop },
): string {
  const facts = [stage.kind, stage.km === null ? null : `${stage.km} km`].filter(
    (fact) => fact !== null,
  );
  const lines = [
    `**${stageTitle(stage, format)}**${facts.length === 0 ? '' : ` (${facts.join(', ')})`}`,
  ];
  if (leg.climbs.length > 0) {
    lines.push(
      '',
      format === RaceFormat.oneDay
        ? 'Points of the course to fly over, in race order:'
        : 'Climbs to fly over:',
      ...leg.climbs.map(
        (climb) =>
          `- ${climb.name}${climb.elevationMeters === null ? '' : `, ${climb.elevationMeters} m`}${pointNote(climb)}`,
      ),
    );
  }
  if (airports !== undefined && (leg.starts || leg.finishes)) {
    const where = (role: string, town: CyclingPlace, airport: TourStop) => {
      const seen = townFromAirport(town, airport);
      return seen.distanceNm === 0
        ? `- ${role} ${seen.town}: at ${airport.ident}`
        : `- ${role} ${seen.town}: ${seen.distanceNm} NM ${seen.compass.toUpperCase()} of ${airport.ident}`;
    };
    lines.push(
      '',
      'Towns to look for:',
      ...(leg.starts ? [where('Start', stage.start, airports.from)] : []),
      ...(leg.finishes ? [where('Finish', stage.finish, airports.to)] : []),
    );
  }
  if (high.length > 0) {
    lines.push(
      '',
      ...high.map(
        (pass) =>
          `Warning: ${pass.name} is crossed at ${pass.crossFeet} ft or more, higher than ${pass.ceilingFeet} ft for this aircraft class without oxygen; fly round it or choose another class.`,
      ),
    );
  }
  return lines.join('\n');
}

export interface ExportFmsResult {
  readonly folder: string;
  readonly files: readonly string[];
  /**
   * Airports of the plans that X-Plane does not have: it cannot load such a
   * leg's plan until their scenery is installed.
   */
  readonly notInXPlane?: readonly string[];
}

export const ImportWarningCode = {
  unresolvedAirport: 'unresolved-airport',
  airportMoved: 'airport-moved',
  airportRenamed: 'airport-renamed',
  distanceChanged: 'distance-changed',
  noScenery: 'no-scenery',
  skippedFile: 'skipped-file',
  /** Plans did not join up: a leg between them was added (`ident`: where it ends). */
  addedLeg: 'added-leg',
  /** Not every airport is in the database: the route keeps the package's figures. */
  notRecalculated: 'not-recalculated',
} as const;
export type ImportWarningCode = (typeof ImportWarningCode)[keyof typeof ImportWarningCode];

export interface ImportWarning {
  readonly code: ImportWarningCode;
  readonly ident?: string;
  readonly file?: string;
  /** Nautical miles: how far the airport moved, or by how much the route changed. */
  readonly nm?: number;
}

export const ImportAction = {
  created: 'created',
  /** A newer version of a tour in the library: it replaced the old, progress kept. */
  replaced: 'replaced',
  /** The library has this tour in the same or a newer version: added as a copy. */
  copied: 'copied',
} as const;
export type ImportAction = (typeof ImportAction)[keyof typeof ImportAction];

export interface ImportTourResult {
  readonly tour: Tour;
  readonly action: ImportAction;
  readonly warnings: readonly ImportWarning[];
}

/** A whole grand tour read from its package: the grand tour, and each part as a tour import. */
export interface ImportGrandTourResult {
  readonly view: GrandTourView;
  /** Created, or copied (new id) when the library has it already: never overwritten. */
  readonly action: ImportAction;
  readonly stages: readonly { readonly number: number; readonly result: ImportTourResult }[];
}

/** An airport this far from where the package put it has moved. */
const MovedNm = 1;
/** A route this much longer or shorter than in the package has changed. */
const ChangedNm = 1;
const NmPerDegree = 60;
const MinutesPerHour = 60;
/** A timetable an airline tour flies: its lines, clock and currency. */
interface FlownTimetable {
  readonly lines: readonly TimetableLine[];
  readonly basis: TimeBasis;
  readonly currency: string | null;
}
/** "2026-12-08" of an ISO instant. */
const IsoDateLength = 10;
const HalfTurnDegrees = 180;
const Half = 0.5;
const DegreesPerRadian = HalfTurnDegrees / Math.PI;

/** A tour name from a plan file's name: without the extension; '' when nothing is left. */
const planName = (fileName: string): string =>
  fileName
    .replace(/\.(lnmpln|fms|gpx|pln)$/i, '')
    .trim()
    .slice(0, ApiLimit.maxTourNameLength);

/** An imported plan's airport this close to the database's one of that ident is it. */
const SameIdentNm = 20;

/** A plan's end named by a note, not a code, flies from the nearest field this close. */
const NoteAirportNm = 30;

/** What a field's ident looks like: ICAO, FAA and X-Plane's own codes. */
const AirportCode = /^[A-Z0-9]{2,8}$/u;

/** The pilot's history, as the badges read it. */
export interface FlightHistory {
  readonly entries: readonly LogbookEntry[];
  readonly flights: readonly FlightSummary[];
  readonly record: (id: string) => Promise<FlightRecord | undefined>;
}

export type BadgesResult = BadgesResponse;

const IsoDayLength = 'YYYY-MM-DD'.length;

export class TourApi {
  private readonly now: () => Date;

  constructor(private readonly options: TourApiOptions) {
    this.now = options.now ?? (() => new Date());
  }

  searchAirports(input: SearchAirportsInput): SearchAirportsResult {
    const { query, limit, ...rest } = input;
    const filters = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as AirportSearchFilters;
    return {
      airports: this.options.airports.search(
        query,
        filters,
        limit ?? ApiLimit.defaultSearchResults,
      ),
      provenance: this.sourced(),
    };
  }

  getAirport(input: GetAirportInput): GetAirportResult {
    // As typed first: a few X-Plane idents are lowercase ("hcsh").
    const airport =
      this.options.airports.airport(input.ident) ??
      this.options.airports.airport(input.ident.toUpperCase());
    if (airport === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No airport ${input.ident} in the database.`);
    }
    return { airport, provenance: this.sourced() };
  }

  /**
   * Surprise Me: the shape, the base (when not given), the stops and the
   * destination are drawn from the seed; the result carries the complete
   * request it ran, to save a candidate or make the same routes again.
   */
  surprise(input: SurpriseInput): GenerateCandidatesResult {
    const { seed, plannedAt, ...rest } = input;
    const given = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as unknown as Omit<SurpriseRequest, 'seed' | 'plannedAt'>;
    const drawn =
      seed === undefined
        ? (this.options.drawSeed ?? (() => Math.floor(Math.random() * ApiLimit.seedRange)))()
        : typeof seed === 'string'
          ? seedFromText(seed)
          : seed;
    const result = surpriseRoutes(
      {
        ...this.withScoreWeights(given),
        seed: drawn,
        plannedAt: new Date(plannedAt ?? this.now()).toISOString(),
      },
      this.routePool(given.aircraftClass, [given.departure]),
      this.options.sights?.(),
    );
    return this.withSceneryToInstall(result);
  }

  /**
   * The $100 hamburger: from the home airport out to a nearby field and
   * back, each way within the badge's reach; every candidate is another field.
   */
  hamburger(input: HamburgerInput): GenerateCandidatesResult {
    const { seed, plannedAt, ...given } = input;
    const drawn =
      seed === undefined
        ? (this.options.drawSeed ?? (() => Math.floor(Math.random() * ApiLimit.seedRange)))()
        : typeof seed === 'string'
          ? seedFromText(seed)
          : seed;
    const request = hamburgerRequest({
      ...Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)),
      departure: given.departure,
      aircraftClass: given.aircraftClass,
      seed: drawn,
      plannedAt: new Date(plannedAt ?? this.now()).toISOString(),
    });
    const result = generateRoutes(
      request,
      this.routePool(request.aircraftClass, [request.departure]),
      this.options.sights?.(),
    );
    return this.withSceneryToInstall(result);
  }

  generateCandidates(input: GenerateCandidatesInput): GenerateCandidatesResult {
    if (input.event !== undefined && input.destination === undefined) {
      throw new ApiError(
        ApiErrorCode.badEvent,
        'An event tour needs the event airport as its destination.',
      );
    }
    let request = toGeneratorRequest(this.withScoreWeights(input), this.options.drawSeed, this.now);
    const pool = this.routePool(request.aircraftClass, [request.departure]);
    let result = generateRoutes(request, pool, this.options.sights?.());
    const { event } = request;
    if (event !== undefined && input.plannedAt === undefined) {
      // Plan to land the day before the event opens: start that morning,
      // then move the whole tour back by the days its legs take.
      const dayBefore = shiftDays(`${event.startDate}T${EventDepartureTime}`, -1);
      request = { ...request, plannedAt: dayBefore };
      result = generateRoutes(request, pool, this.options.sights?.());
      const late = Math.max(
        0,
        ...result.candidates.map((candidate) =>
          daysLate(candidate.legs.at(-1)?.arriveAt ?? request.plannedAt, event.startDate),
        ),
      );
      if (late > 0) {
        request = { ...request, plannedAt: shiftDays(dayBefore, -late) };
        result = generateRoutes(request, pool, this.options.sights?.());
      }
    }
    return this.withSceneryToInstall(result);
  }

  /** The test presets: requests of the built-in test tours, to start from or adapt. */
  getPresets(): { readonly presets: readonly TestPreset[] } {
    return { presets: TestPresets };
  }

  async routeWarnings(input: TourIdInput): Promise<RouteWarningsResult> {
    const tour = await this.tour(input.id);
    return { id: tour.id, name: tour.name, legs: tour.legs.length, warnings: tour.warnings };
  }

  /**
   * The pilot's tour awards, the newest first: one for each version of a
   * tour flown to the end, kept when the tour changes or is deleted.
   */
  async listAwards(): Promise<{ awards: TourAward[] } & WithProvenance> {
    if (this.options.awards === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Awards are not available here.');
    }
    return {
      awards: await this.keepAwards(await this.finishedTours()),
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: ["the tours' progress (legs flown, recorded or from a logbook)"],
        at: this.now().toISOString(),
      },
    };
  }

  private async finishedTours(): Promise<Tour[]> {
    const finished = await this.library().list({ status: TourStatus.completed });
    const tours: Tour[] = [];
    for (const summary of finished.tours) {
      const tour = await this.library().get(summary.id);
      if (tour !== undefined) tours.push(tour);
    }
    return tours;
  }

  private badgesRead: Promise<unknown> = Promise.resolve();

  /**
   * The pilot's badges (awards slice 3): every badge earned and those still
   * to earn (hidden ones only once earned), and the levels reached since
   * the pilot last looked. Until the first levels are marked seen, it
   * says instead how many badges the past flights had already earned.
   */
  listBadges(): Promise<BadgesResult & WithProvenance> {
    const next = this.badgesRead.then(() => this.workOutBadges());
    this.badgesRead = next.catch(() => undefined);
    return next;
  }

  private async workOutBadges(): Promise<BadgesResult & WithProvenance> {
    const store = this.options.badges;
    const history = this.options.flightHistory;
    if (store === undefined || history === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Badges are not available here.');
    }
    const [records, past] = await Promise.all([store.read(), history()]);
    const known: Record<string, FlightFacts | null> = { ...records.flights };
    let learned = false;
    const recorded: FlightFacts[] = [];
    for (const summary of past.flights) {
      let facts = known[summary.id];
      if (facts === undefined) {
        const record = await past.record(summary.id);
        if (record === undefined) continue;
        facts = factsOfFlight(record, this.options.timeZone) ?? null;
        known[summary.id] = facts;
        learned = true;
      }
      if (facts !== null) recorded.push(facts);
    }
    // A logbook line of a recorded flight (same day and airports) is the same flight.
    const flownDay = new Set(
      recorded.map((facts) => `${facts.at.slice(0, IsoDayLength)} ${facts.from} ${facts.to ?? ''}`),
    );
    // Each airport is looked up once: every badge asks about the same few.
    const looked = new Map<string, AirportDetail | undefined>();
    const airport = (ident: string): AirportDetail | undefined => {
      if (!looked.has(ident)) looked.set(ident, this.options.airports.airport(ident));
      return looked.get(ident);
    };
    const logged = past.entries
      .map((entry) => {
        const from = airport(entry.from.trim().toUpperCase());
        const to = airport(entry.to.trim().toUpperCase());
        const distance =
          from === undefined || to === undefined || from.ident === to.ident
            ? 0
            : greatCircleDistanceNm(from, to);
        return factsOfLogbook(entry, distance);
      })
      .filter(
        (facts) =>
          !flownDay.has(`${facts.at.slice(0, IsoDayLength)} ${facts.from} ${facts.to ?? ''}`),
      );
    const awards =
      this.options.awards === undefined ? [] : await this.keepAwards(await this.finishedTours());
    const items: BadgeItem[] = [
      ...recorded.map((facts) => ({ kind: 'flight' as const, facts })),
      ...logged.map((facts) => ({ kind: 'flight' as const, facts })),
      ...awards.map((award) => ({ kind: 'award' as const, at: award.completedAt })),
    ];
    const islands =
      this.options.islands === undefined
        ? undefined
        : await this.options.islands().catch(() => undefined);
    const islandOf = new Map<string, number | undefined>();
    const island = (ident: string): number | undefined => {
      if (islands === undefined) return undefined;
      if (!islandOf.has(ident)) {
        const place = airport(ident);
        islandOf.set(
          ident,
          place === undefined ? undefined : islandAt(islands, place.latitude, place.longitude),
        );
      }
      return islandOf.get(ident);
    };
    const states = pilotBadges(items, { airport, island });
    const reached = states.flatMap((state) =>
      state.earned.map((level) => ({ id: state.id, level: level.level })),
    );
    const firstLook = records.seen === null;
    const told = new Set(records.seen ?? []);
    const fresh = firstLook
      ? []
      : reached.filter((level) => !told.has(badgeLevelKey(level.id, level.level)));
    // Before the pilot has been told anything, every look says how many
    // badges the past already earned, until the UI marks them seen.
    if (learned) await store.write({ seen: records.seen, flights: known });
    return {
      badges: states.filter((state) => !state.hidden || state.level > 0),
      hiddenLeft: states.filter((state) => state.hidden && state.level === 0).length,
      fresh,
      alreadyHad: firstLook ? states.filter((state) => state.level > 0).length : null,
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: [
          'flights recorded by the application',
          "X-Plane's and Little Navmap's logbooks",
          'finished tours',
        ],
        at: this.now().toISOString(),
      },
    };
  }

  /** The pilot has seen these badge levels ("grass-roots:2"): no toast for them again. */
  async markBadgesSeen(input: MarkBadgesSeenInput): Promise<{ seen: number }> {
    const store = this.options.badges;
    if (store === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Badges are not available here.');
    }
    const next = this.badgesRead.then(async () => {
      const records = await store.read();
      const seen = [...new Set([...(records.seen ?? []), ...input.keys])];
      await store.write({ seen, flights: records.flights });
      return { seen: seen.length };
    });
    this.badgesRead = next.catch(() => undefined);
    return next;
  }

  private awardsWritten: Promise<unknown> = Promise.resolve();

  /** The kept awards with those of these finished tours added (one write at a time). */
  private keepAwards(tours: readonly Tour[]): Promise<TourAward[]> {
    const store = this.options.awards;
    if (store === undefined) return Promise.resolve([]);
    const next = this.awardsWritten.then(async () => {
      const { awards, added } = withNewAwards(await store.list(), tours);
      if (added > 0) await store.save(awards);
      return awards;
    });
    this.awardsWritten = next.catch(() => undefined);
    return next;
  }

  /** Flights, hours, landings, distance, places and records (the Statistics section). */
  async pilotStatistics(): Promise<PilotStatistics & WithProvenance> {
    if (this.options.pilotStatistics === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Statistics are not available here.');
    }
    return {
      ...(await this.options.pilotStatistics()),
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: ["X-Plane's logbooks (Output/logbooks)", 'flights recorded by the application'],
        at: this.now().toISOString(),
      },
    };
  }

  /**
   * Places to eat near each field, from OpenStreetMap: named restaurants,
   * cafés and the like within 2 km, nearest first. One field at a time,
   * as Overpass asks of its users; a field unknown here is left out.
   */
  async fieldFood(
    input: FieldFoodInput,
  ): Promise<{ readonly fields: readonly FieldFood[] } & WithProvenance> {
    if (this.options.fieldFood === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Looking for food is not available here.');
    }
    const fields: FieldFood[] = [];
    for (const ident of [...new Set(input.idents.map((given) => given.toUpperCase()))]) {
      const airport = this.options.airports.airport(ident);
      if (airport === undefined) continue;
      fields.push(await this.options.fieldFood(airport, input.language ?? 'en'));
    }
    return {
      fields,
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: ['© OpenStreetMap contributors (ODbL), via the Overpass API'],
        at: this.now().toISOString(),
      },
    };
  }

  /**
   * Each leg's departure and arrival against the TAFs at the planned times,
   * VFR or IFR minima (the weather check of route candidates).
   */
  async checkWeather(input: CheckWeatherInput): Promise<CandidateWeather & WithProvenance> {
    if (this.options.tafs === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'The weather check is not available here.');
    }
    let legs: readonly { from: string; to: string; departAt: string; arriveAt: string }[];
    let visualRules = input.visualRules ?? true;
    if (input.tourId === undefined) {
      legs = (input.legs ?? []).map((leg) => ({
        ...leg,
        from: leg.from.toUpperCase(),
        to: leg.to.toUpperCase(),
      }));
    } else {
      const tour = await this.tour(input.tourId);
      legs = tour.legs;
      visualRules =
        input.visualRules ??
        (tour.rules.flightRules === FlightRules.any
          ? tour.aircraft.profile.visualRules
          : tour.rules.flightRules === FlightRules.vfr);
    }
    const idents = [...new Set(legs.flatMap((leg) => [leg.from, leg.to]))];
    const airports = idents
      .map((ident) => this.options.airports.airport(ident))
      .filter((airport) => airport !== undefined);
    const tafs = await this.options.tafs(airports);
    return {
      ...candidateWeather(legs, tafs, visualRules),
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: ['aviationweather.gov TAFs'],
        at: this.now().toISOString(),
      },
    };
  }

  async logbookStats(): Promise<LogbookStats> {
    const history = (await this.options.pilotHistory?.()) ?? {
      visited: [],
      lastLanding: null,
      logbookFlights: 0,
    };
    return {
      visitedCount: history.visited.length,
      visited: history.visited,
      lastLanding: history.lastLanding,
      logbookFlights: history.logbookFlights,
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: ["X-Plane's logbooks (Output/logbooks)", 'flights recorded by the application'],
        at: this.now().toISOString(),
      },
    };
  }

  /**
   * A route joined from pieces of candidates, built and scored like them.
   * The pieces may come from other runs (`otherRequests`) of the same
   * aircraft class; the route is scored in the context of `request`.
   */
  composeHybrid(input: ComposeHybridInput): HybridResult {
    const request = toGeneratorRequest(input.request);
    const others = (input.otherRequests ?? []).map((other) => toGeneratorRequest(other));
    const otherClass = others.find((other) => other.aircraftClass !== request.aircraftClass);
    if (otherClass !== undefined) {
      throw new ApiError(
        ApiErrorCode.badHybrid,
        `A run for ${otherClass.aircraftClass} cannot join a hybrid for ${request.aircraftClass}.`,
      );
    }
    // Each run with its own pool, as it was generated, so its candidates come out the same.
    const poolOf = (each: GeneratorRequest) =>
      this.routePool(each.aircraftClass, [each.departure, each.destination]);
    const pool = poolOf(request);
    const result = generateRoutes(request, pool, this.options.sights?.());
    const context = generatorContext(result.request, pool);
    if (context === undefined || result.candidates.length === 0) {
      throw new ApiError(ApiErrorCode.noSuchCandidate, 'The request gives no candidates.');
    }
    const runs = [
      result,
      ...others.map((other) => generateRoutes(other, poolOf(other), this.options.sights?.())),
    ];
    let route;
    try {
      route = hybridAirports(
        runs.map((run) => run.candidates),
        input.sections,
        request.topology,
        { departure: request.departure, destination: request.destination },
      );
    } catch (error) {
      if (error instanceof HybridError) throw new ApiError(ApiErrorCode.badHybrid, error.message);
      throw error;
    }
    const used = new Map<string, { run: number; rank: number }>();
    for (const section of input.sections) {
      const run = sectionRun(section);
      used.set(`${run}:${section.rank}`, { run, rank: section.rank });
    }
    return {
      request: result.request,
      candidate: buildRoute(route.airports, context),
      notes: route.notes,
      sources: [...used.values()].map(({ run, rank }) => {
        const source = runs[run]?.candidates[rank - 1];
        return { run, rank, total: source?.score.total ?? 0, totalNm: source?.totalNm ?? 0 };
      }),
      provenance: this.calculated(),
    };
  }

  /** Saves a hybrid as a new tour; the tour remembers its pieces and their runs. */
  async saveHybridTour(input: SaveHybridTourInput): Promise<TourResult> {
    const library = this.library();
    const hybrid = this.composeHybrid(input);
    const own = input.sections.find((section) => sectionRun(section) === 0);
    const first = own?.rank ?? 1;
    const made = tourFromCandidate(hybrid.candidate, hybrid.request, first, {
      id: this.newId(),
      name: cleanText(input.name),
      now: this.now(),
      provenance: this.tourProvenance(),
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      ...(input.tags === undefined ? {} : { tags: input.tags.map(cleanText) }),
    });
    const others = (input.otherRequests ?? []).map((other) => toGeneratorRequest(other));
    const tour: Tour = {
      ...made,
      generation: {
        request: hybrid.request,
        rank: first,
        edited: false,
        hybrid: input.sections,
        ...(others.length === 0 ? {} : { hybridRequests: others }),
      },
    };
    await library.create(await this.ifrIfInstrument(tour));
    return { tour: (await library.get(tour.id)) ?? tour };
  }

  /**
   * A request with the user's weights when it brings none, so the result's
   * request (saved with a tour) gives the same order again.
   */
  private withScoreWeights<T extends { readonly scoreWeights?: ScoreWeights | undefined }>(
    request: T,
  ): T {
    if (request.scoreWeights !== undefined) return request;
    const weights = this.options.scoreWeights?.();
    return weights === undefined || Object.keys(weights).length === 0
      ? request
      : { ...request, scoreWeights: weights };
  }

  getAlternates(input: GetAlternatesInput): GetAlternatesResult {
    const ident = input.ident.toUpperCase();
    const pool = this.options.airports.generatorPool();
    const destination = pool.find((airport) => airport.ident === ident);
    if (destination === undefined) {
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(ApiErrorCode.notFound, `No airport ${input.ident} in the database.`)
        : new ApiError(
            ApiErrorCode.notUsable,
            `${ident} is not a land airport; alternates are for land airports only.`,
          );
    }
    const aircraft = AircraftClasses[input.aircraftClass];
    const radiusNm = input.radiusNm ?? aircraft.diversionNm;
    const rules = {
      aircraft,
      avoidHubs: input.avoidHubs ?? aircraft.avoidHubs,
      ...(input.allowClosed === undefined ? {} : { allowClosed: input.allowClosed }),
      ...(input.allowMilitary === undefined ? {} : { allowMilitary: input.allowMilitary }),
      ...(input.countries === undefined ? {} : { countries: input.countries }),
    };
    const variation = magneticVariation(
      destination,
      input.at === undefined ? this.now() : new Date(input.at),
    );
    const candidates = pool.filter((airport) => canBeAlternate(airport, rules));
    return {
      ident,
      radiusNm,
      variation,
      alternates: alternatesNear(destination, candidates, aircraft, radiusNm, variation).slice(
        0,
        input.count ?? GeneratorLimit.alternatesPerLeg,
      ),
      provenance: this.calculated(),
    };
  }

  /** Saves a candidate as a new tour in the library. */
  async saveTour(input: SaveTourInput): Promise<TourResult> {
    const library = this.library();
    const request = toGeneratorRequest(input.request);
    const result = generateRoutes(
      request,
      this.routePool(request.aircraftClass, [request.departure]),
      this.options.sights?.(),
    );
    const candidate = result.candidates[input.rank - 1];
    if (candidate === undefined) {
      throw new ApiError(
        ApiErrorCode.noSuchCandidate,
        `The request gives ${result.candidates.length} candidates; there is no number ${input.rank}.`,
      );
    }
    const tour = tourFromCandidate(candidate, result.request, input.rank, {
      id: this.newId(),
      name: cleanText(input.name),
      now: this.now(),
      provenance: this.tourProvenance(),
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      ...(input.tags === undefined ? {} : { tags: input.tags.map(cleanText) }),
    });
    await library.create(await this.ifrIfInstrument(tour));
    return { tour: (await library.get(tour.id)) ?? tour };
  }

  /**
   * IFR routes for the legs of a tour (all, or the ones given) from
   * X-Plane's navdata: SID, airways, STAR and approach (section 22).
   */
  async planIfrRoutes(input: PlanIfrRoutesInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const missing = (input.legs ?? []).find((index) => index >= original.legs.length);
    if (missing !== undefined) {
      throw new ApiError(ApiErrorCode.badEdit, `the tour has no leg ${missing + 1}`);
    }
    let metars: MetarReports | undefined;
    if (input.byWind === true) {
      if (this.options.metars === undefined) {
        throw new ApiError(ApiErrorCode.noTourStore, 'METARs are not available here.');
      }
      const airports = [...new Set(original.stops.map((stop) => stop.ident))]
        .map((ident) => this.options.airports.airport(ident))
        .filter((airport) => airport !== undefined);
      metars = await this.options.metars(airports);
    }
    const navdata = this.options.navdata;
    const noNavdata = () =>
      new ApiError(
        ApiErrorCode.noNavdata,
        "X-Plane's navdata (earth_awy.dat, CIFP) was not found: set the X-Plane folder.",
      );
    if (navdata === undefined) throw noNavdata();
    // Routed on the tour as it is when written: a leg flown or an edit
    // made while the METARs were read is kept. The navdata is local.
    const tour = await this.change(input.id, async (current) => {
      if ((input.legs ?? []).some((index) => index >= current.legs.length)) {
        throw new ApiError(ApiErrorCode.badEdit, 'the tour changed: it has fewer legs now');
      }
      const routed = await withIfrRoutes(current, navdata, input.legs, metars);
      if (routed === undefined) throw noNavdata();
      return { ...routed, updatedAt: this.now().toISOString() };
    });
    return { tour };
  }

  /** The legs flown direct again. */
  async clearIfrRoutes(input: TourIdInput): Promise<TourResult> {
    const tour = await this.change(input.id, (current) => ({
      ...withoutIfrRoutes(current),
      updatedAt: this.now().toISOString(),
    }));
    return { tour };
  }

  /** The airports X-Plane has: not those that only a scenery folder has. */
  private xplanePool(): readonly GeneratorAirport[] {
    return airportsInXPlane(this.options.airports.generatorPool());
  }

  /** The pilot's scenery folders, as last read (docs/features/scenery-folders.md). */
  sceneryFolders(): SceneryFoldersResult {
    return { folders: this.options.airports.sceneryFolders?.() ?? [] };
  }

  /** What to install before flying to these airports. */
  sceneryToInstall(idents: readonly string[]): SceneryToInstall[] {
    return this.options.airports.sceneryToInstall?.(idents) ?? [];
  }

  /** The routes, with the scenery their airports wait for. */
  private withSceneryToInstall(result: GeneratorResult): GenerateCandidatesResult {
    const waiting = this.sceneryToInstall(
      result.candidates.flatMap((candidate) =>
        candidate.airports.filter(needsInstall).map((airport) => airport.ident),
      ),
    );
    return {
      ...result,
      ...(waiting.length === 0 ? {} : { sceneryToInstall: waiting }),
      provenance: this.calculated(),
    };
  }

  /** The airports a route may use: IFR classes need an instrument approach (section 22). */
  private routePool(
    classId: SurpriseRequest['aircraftClass'],
    keep: readonly (string | undefined)[],
  ): readonly GeneratorAirport[] {
    return instrumentPool(
      this.options.airports.generatorPool(),
      classId,
      this.options.navdata?.approachAirports(),
      keep,
    );
  }

  /** A new tour of an IFR class gets its IFR routes, when the navdata is there. */
  private async ifrIfInstrument(tour: Tour): Promise<Tour> {
    if (tour.aircraft.profile.visualRules || this.options.navdata === undefined) return tour;
    try {
      return (await withIfrRoutes(tour, this.options.navdata)) ?? tour;
    } catch {
      // The tour is saved direct; IFR routes can be asked for again.
      return tour;
    }
  }

  async listTours(input: ListToursInput = {}): Promise<TourListing> {
    const filter = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    );
    return this.library().list(filter);
  }

  async getTour(input: TourIdInput): Promise<TourResult> {
    const tour = await this.tour(input.id);
    const waiting = this.sceneryToInstall(tour.stops.map((stop) => stop.ident));
    return { tour, ...(waiting.length === 0 ? {} : { sceneryToInstall: waiting }) };
  }

  /**
   * A leg as IVAO's flight plan and the link that opens its form filled in
   * (plan, section 22). A leg with fewer than two alternates of its own (an
   * imported tour keeps none) gets the nearest suitable ones for the tour's
   * class; a VFR leg's waypoints are named by their nearest settlements.
   */
  async ivaoFlightPlan(
    input: LegInput,
  ): Promise<{ readonly plan: IvaoFlightPlan; readonly link: string }> {
    const tour = await this.tour(input.id);
    const leg = tour.legs[input.leg];
    const destination = tour.stops[input.leg + 1];
    if (leg === undefined || destination === undefined) {
      throw new ApiError(ApiErrorCode.noSuchLeg, `The tour has no leg ${input.leg + 1}.`);
    }
    let alternates: readonly string[] = [];
    if (leg.alternates.length < IvaoAlternates) {
      try {
        alternates = this.getAlternates({
          ident: destination.ident,
          aircraftClass: tour.aircraft.classId,
          count: IvaoAlternates + leg.alternates.length + 1,
          at: leg.departAt,
        }).alternates.map((alternate) => alternate.ident);
      } catch {
        // A destination not in the database, or not a land airport: the leg's own only.
      }
    }
    const lookup = this.options.nearestSettlement;
    const vfr = leg.ifr === undefined && tour.rules.flightRules !== FlightRules.ifr;
    const places =
      vfr && lookup !== undefined
        ? await Promise.all((leg.waypoints ?? []).map((waypoint) => lookup(waypoint)))
        : [];
    const plan = ivaoFlightPlan(tour, input.leg, this.now(), { alternates, places });
    if (plan === undefined) {
      throw new ApiError(ApiErrorCode.noSuchLeg, `The tour has no leg ${input.leg + 1}.`);
    }
    return { plan, link: ivaoFlightPlanLink(plan) };
  }

  /**
   * Names a tour's unnamed waypoints ("POI", "WP3"): by the bay, lake,
   * castle or village within 1 NM (Wikidata), else by a number of their
   * own, POI1, POI2… Only idents and names change, so results, times and
   * distances stay. `unanswered`: points Wikidata gave no answer for; they
   * are numbered, and asking again may name them.
   */
  async nameWaypoints(input: TourIdInput): Promise<NameWaypointsResult> {
    const lookup = this.options.nearbyPlaces;
    if (lookup === undefined) {
      throw new ApiError(ApiErrorCode.notFound, 'No lookup of place names is set up.');
    }
    const before = await this.tour(input.id);
    const points = [
      ...new Map(
        before.legs
          .flatMap((leg) => leg.waypoints)
          .filter(isUnnamedWaypoint)
          .map((point) => [waypointKey(point), point]),
      ),
    ];
    const places = new Map<string, readonly NearbyPlace[]>();
    let unanswered = 0;
    const queue = points.values();
    const ask = async (): Promise<void> => {
      for (let next = queue.next(); next.done !== true; next = queue.next()) {
        const [key, point] = next.value;
        try {
          places.set(key, await lookup(point));
        } catch {
          unanswered += 1;
        }
      }
    };
    await Promise.all(Array.from({ length: PlaceLookupsAtOnce }, ask));
    const tour = await this.change(input.id, (current) => {
      const paths = namedWaypoints(
        current.legs.map((leg) => leg.waypoints),
        places,
      );
      return {
        ...current,
        legs: current.legs.map((leg, index) => ({ ...leg, waypoints: paths[index] ?? [] })),
        updatedAt: this.now().toISOString(),
      };
    });
    const left = new Set(
      tour.legs
        .flatMap((leg) => leg.waypoints)
        .filter(isUnnamedWaypoint)
        .map(waypointKey),
    );
    return {
      tour,
      named: points.filter(([key]) => !left.has(key)).length,
      numbered: left.size,
      unanswered,
    };
  }

  async copyTour(input: CopyTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const at = this.now().toISOString();
    const tour: Tour = {
      ...original,
      id: this.newId(),
      name: cleanText(input.name ?? `${original.name} (2)`),
      createdAt: at,
      updatedAt: at,
      favorite: false,
      progress: {
        status: 'planned',
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
    await this.library().create(tour);
    if (original.cover) {
      const bytes = await this.library().readCover(original.id, original.cover.mediaType);
      if (bytes !== undefined)
        await this.library().writeCover(tour.id, original.cover.mediaType, bytes);
    }
    return { tour };
  }

  /**
   * The tour flown the other way round, as a new tour beside the original:
   * stops in reverse order, every figure worked out again, its own
   * progress. Leg rules come along where they do not depend on the
   * direction (reversedLegExtras).
   */
  async reverseTour(input: ReverseTourInput): Promise<TourResult> {
    const original = await this.tour(input.id);
    const at = this.now().toISOString();
    // Each leg flown the other way keeps its waypoints, reversed: its
    // distance and time follow them (reversedLegExtras keeps the rest).
    const paths = [...original.legs].reverse().map((leg) => [...leg.waypoints].reverse());
    const rerouted = this.reroute(withoutTestFlight(original), reversedRoute(original), {
      paths,
    });
    const tour: Tour = {
      ...rerouted,
      id: this.newId(),
      version: TourFormat.firstVersion,
      name: cleanText(input.name ?? `${original.name} (reverse)`),
      createdAt: at,
      updatedAt: at,
      favorite: false,
      legs: reversedLegExtras(original.legs, rerouted.legs),
      progress: {
        status: 'planned',
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
    await this.library().create(tour);
    if (original.cover) {
      const bytes = await this.library().readCover(original.id, original.cover.mediaType);
      if (bytes !== undefined)
        await this.library().writeCover(tour.id, original.cover.mediaType, bytes);
    }
    return { tour };
  }

  async updateTour(input: UpdateTourInput): Promise<TourResult> {
    // Read before the change, which runs on the tour as it is on disk and must not wait.
    const performance =
      input.aircraftPerformance === undefined || input.aircraftPerformance === null
        ? input.aircraftPerformance
        : input.aircraftPerformance === 'littleNavmap'
          ? await this.littleNavmapAircraft()
          : await this.profileAircraft(input.aircraftPerformance.profileId);
    const tour = await this.change(input.id, (original) =>
      this.updatedTour(original, input, performance),
    );
    return { tour };
  }

  /** The tour with the fields of the input changed; untouched fields stay as they are. */
  private updatedTour(
    original: Tour,
    input: UpdateTourInput,
    performance: TourAircraftPerformance | null | undefined,
  ): Tour {
    const legChanges = new Map((input.legs ?? []).map((change) => [change.index, change]));
    const missing = [...legChanges.keys()].find((index) => index >= original.legs.length);
    if (missing !== undefined) {
      throw new ApiError(ApiErrorCode.badEdit, `the tour has no leg ${missing + 1}`);
    }
    let tour: Tour = {
      ...original,
      ...(input.name === undefined ? {} : { name: cleanText(input.name) }),
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      ...(input.tags === undefined ? {} : { tags: input.tags.map(cleanText) }),
      ...(input.favorite === undefined ? {} : { favorite: input.favorite }),
      ...(input.authorName === undefined
        ? {}
        : {
            author: {
              ...original.author,
              name: cleanText(input.authorName ?? '').trim() || null,
            },
          }),
      ...(input.rules === undefined ? {} : { rules: input.rules }),
      ...(input.reviewed === true ? { reviewed: true } : {}),
      ...(input.briefings === undefined ? {} : { briefings: input.briefings }),
      ...(input.scenery === undefined
        ? {}
        : {
            scenery: input.scenery.map((item) => ({
              ...item,
              ident: item.ident === null ? null : this.sceneryIdent(item.ident),
            })),
          }),
      ...(input.coverCredit === undefined || !original.cover
        ? {}
        : { cover: { ...original.cover, credit: cleanText(input.coverCredit) } }),
      ...(legChanges.size === 0
        ? {}
        : {
            legs: original.legs.map((leg, index) => {
              const change = legChanges.get(index);
              if (change === undefined) return leg;
              return {
                ...leg,
                ...(change.rules === undefined ? {} : { rules: change.rules }),
                ...(change.waypoints === undefined
                  ? {}
                  : { waypoints: change.waypoints.map((point) => this.airportPoint(point)) }),
                ...(change.booklet === undefined ? {} : { booklet: change.booklet }),
              };
            }),
          }),
      updatedAt: this.now().toISOString(),
    };
    if (input.aircraftClass !== undefined && input.aircraftClass !== tour.aircraft.classId) {
      tour = {
        ...tour,
        aircraft: {
          ...tour.aircraft,
          classId: input.aircraftClass,
          profile: AircraftClasses[input.aircraftClass],
        },
      };
    }
    if (performance !== undefined) {
      const aircraft = { classId: tour.aircraft.classId, profile: tour.aircraft.profile };
      tour = {
        ...tour,
        aircraft: performance === null ? aircraft : { ...aircraft, performance },
      };
    }
    const aircraftChanged =
      tour.aircraft.classId !== original.aircraft.classId ||
      JSON.stringify(tour.aircraft.performance) !== JSON.stringify(original.aircraft.performance);
    const plannedAt =
      input.plannedAt === undefined ? undefined : new Date(input.plannedAt).toISOString();
    const newTime = plannedAt !== undefined && plannedAt !== original.plannedAt;
    // The customs rule changes the route's warnings and which stops are customs stops.
    const customsChanged = (tour.rules.customs === true) !== (original.rules.customs === true);
    // New waypoints make a leg longer or shorter: its time and the schedule follow.
    const waypointsChanged = [...legChanges.values()].some(
      (change) => change.waypoints !== undefined,
    );
    if (newTime || customsChanged || waypointsChanged || aircraftChanged) {
      tour = this.reroute(
        tour,
        tour.stops.map((stop) => stop.ident),
        newTime ? { plannedAt } : {},
      );
    }
    return tour;
  }

  /**
   * Which tours of the library the profile's aircraft can fly: the ones
   * with an airport whose runways it cannot use (too short, or of a kind
   * or surface it does not take), and those airports. An airport the
   * database does not know is not counted against a tour.
   */
  async toursForAircraft(input: AircraftProfileIdInput): Promise<ToursForAircraft> {
    const need = await this.profileAircraft(input.id);
    const pool = new Map(
      this.options.airports.generatorPool().map((airport) => [airport.ident, airport]),
    );
    const fits = new Map<string, boolean>();
    const fitsAt = (ident: string): boolean => {
      let fit = fits.get(ident);
      if (fit === undefined) {
        const airport = pool.get(ident);
        fit = airport === undefined || runwayFit(airport, need).fits;
        fits.set(ident, fit);
      }
      return fit;
    };
    const { tours } = await this.library().list({});
    return {
      profile: need.name,
      minRunwayMeters: need.minRunwayMeters,
      unfit: tours.flatMap((tour) => {
        const airports = [...new Set(tour.route)].filter((ident) => !fitsAt(ident));
        return airports.length === 0 ? [] : [{ tourId: tour.id, airports }];
      }),
    };
  }

  /** The aircraft Little Navmap has open, as a tour keeps it. */
  /** One of the pilot's aircraft profiles, as a tour checks its runways against it. */
  private async profileAircraft(id: string): Promise<TourAircraftPerformance> {
    const profile = await this.profileLibrary().get(id);
    if (profile === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No aircraft profile ${id}.`);
    }
    return tourAircraftPerformance(profile, this.now());
  }

  private async littleNavmapAircraft(): Promise<TourAircraftPerformance> {
    const performance = await this.options.littleNavmapPerformance?.();
    if (performance === undefined) {
      throw new ApiError(
        ApiErrorCode.notFound,
        'Little Navmap has no aircraft performance file open: open one there ' +
          '(Aircraft > Open Aircraft Performance) and try again.',
      );
    }
    return tourAircraftPerformance(performance, this.now());
  }

  /** Adds, removes, moves or replaces stops; every figure is worked out again. */
  async editTour(input: EditTourInput): Promise<EditTourResult> {
    const added = input.edits.flatMap((edit) =>
      edit.kind === TourEditKind.add || edit.kind === TourEditKind.replace
        ? [edit.ident.toUpperCase()]
        : [],
    );
    let droppedResults = 0;
    const tour = await this.change(input.id, (original) => {
      let edited: ReturnType<typeof applyEditsWithOrigins>;
      try {
        edited = applyEditsWithOrigins(
          editableIdents(original),
          isLoopType(original.type),
          input.edits,
        );
      } catch (error) {
        if (error instanceof TourEditError) throw new ApiError(ApiErrorCode.badEdit, error.message);
        throw error;
      }
      const rerouted = this.reroute(original, edited.route, {
        added,
        stopOrigins: edited.origins,
      });
      droppedResults = countDroppedResults(original.progress, rerouted.progress);
      return rerouted;
    });
    return { tour, droppedResults };
  }

  async removeTour(input: TourIdInput): Promise<RemoveTourResult> {
    // A finished tour's award is kept before the tour goes.
    const going = await this.library().get(input.id);
    if (going !== undefined) await this.keepAwards([going]);
    const moved = await this.library().remove(input.id, this.now());
    if (!moved) throw this.noSuchTour(input.id);
    return { id: input.id, movedToTrash: true };
  }

  /**
   * One FMS plan per leg into X-Plane's `Output/FMS plans` (or `folder`),
   * named by its airports (UKKK-LBBG.fms). Every tour and the pilot's own
   * plans share the folder: another plan of that name stays, and this one
   * becomes UKKK-LBBG-2.fms.
   */
  async exportFms(input: TourIdInput & { readonly folder?: string }): Promise<ExportFmsResult> {
    const tour = await this.tour(input.id);
    const folder = input.folder ?? this.options.fmsFolder?.();
    if (folder === undefined) {
      throw new ApiError(
        ApiErrorCode.noFmsFolder,
        'X-Plane 12 was not found, so there is no Output/FMS plans folder to write to.',
      );
    }
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    const icaoOf = await this.icaoCodes();
    for (const plan of tourFms(tour, fileSlug(tour.name), this.now(), icaoOf)) {
      const file = await fmsPlanFile(folder, fmsPlanName(plan), plan.content);
      await writeFile(file, plan.content, 'utf8');
      files.push(file);
    }
    const missing = this.missingInXPlane(tour);
    return { folder, files, ...(missing.length === 0 ? {} : { notInXPlane: missing }) };
  }

  /**
   * One Little Navmap plan per leg, into Little Navmap's plan folder (or
   * `folder`), in a folder named after the tour.
   */
  async exportLnmpln(input: TourIdInput & { readonly folder?: string }): Promise<ExportFmsResult> {
    const tour = await this.tour(input.id);
    const folder = await this.plansFolder(tour, input.folder);
    await mkdir(folder, { recursive: true });
    const files: string[] = [];
    const ground = await this.highestGround(tour);
    for (const plan of tourLnmpln(tour, fileSlug(tour.name), this.now(), ground)) {
      const file = path.join(folder, plan.name);
      await writeFile(file, plan.content, 'utf8');
      files.push(file);
    }
    const missing = this.missingInXPlane(tour);
    return { folder, files, ...(missing.length === 0 ? {} : { notInXPlane: missing }) };
  }

  /** Writes one leg's Little Navmap plan and opens it in Little Navmap. */
  async openLegInLittleNavmap(input: LegInput): Promise<{ readonly file: string }> {
    const tour = await this.tour(input.id);
    const ground = await this.highestGround(tour, { only: input.leg });
    const plan = tourLnmpln(tour, fileSlug(tour.name), this.now(), ground)[input.leg];
    if (plan === undefined) {
      throw new ApiError(ApiErrorCode.noSuchLeg, `The tour has no leg ${input.leg + 1}.`);
    }
    const folder = await this.plansFolder(tour);
    await mkdir(folder, { recursive: true });
    const file = path.join(folder, plan.name);
    await writeFile(file, plan.content, 'utf8');
    this.options.openPlan?.(file);
    return { file };
  }

  /**
   * A tour from flight plan files (Little Navmap, X-Plane FMS, GPX), one leg
   * each, flown in the order given. The ends must be airports of the
   * database, by ident or, failing that, the nearest within the match
   * radius; the route is worked out again, with the points between the
   * airports as the legs' waypoints.
   */
  async importLnmpln(input: ImportLnmplnInput): Promise<ImportPlansResult> {
    const plans = input.plans.flatMap((file) => {
      try {
        const plan = parsePlanFile(file.name, file.text);
        return input.splitAtAirports === true
          ? splitAtAirports(plan).map((leg) => ({ file, plan: leg }))
          : [{ file, plan }];
      } catch (error) {
        if (error instanceof LnmplnError)
          throw new ApiError(ApiErrorCode.badPlan, `${file.name}: ${error.message}`);
        throw error;
      }
    });
    // One file cut at its airports is still named after the file.
    const single = input.plans.length === 1 ? input.plans[0]?.name : undefined;
    return this.importPlans({
      ...input,
      plans,
      ...(input.name === undefined && single !== undefined ? { name: planName(single) } : {}),
    });
  }

  /**
   * What the tours of a folder of flight plans would be (plan, "Tour from
   * a folder of plans"): the folder is one tour, each folder in it another;
   * the legs in the order flown, what does not join up, what the logbooks
   * have flown already. Nothing is saved.
   */
  async previewPlanFolder(input: PreviewPlanFolderInput): Promise<PlanFolderPreview> {
    return (await this.planFolderPreview(input)).preview;
  }

  /**
   * The tours of a folder of flight plans, made or (the folder imported
   * before) updated with their flown legs kept; see previewPlanFolder.
   */
  async importPlanFolder(input: ImportPlanFolderInput): Promise<{
    readonly results: readonly (ImportPlansResult & {
      readonly folder: string;
      readonly updated: boolean;
      readonly flownLegs: number;
    })[];
  }> {
    const { preview, groups } = await this.planFolderPreview(input);
    const wanted: NonNullable<ImportPlanFolderInput['tours']> =
      input.tours ?? preview.tours.map((tour) => ({ folder: tour.folder }));
    const entries = (await this.options.logbookEntries?.()) ?? [];
    const results = [];
    for (const choice of wanted) {
      const group = groups.find((entry) => entry.folder === choice.folder);
      const shown = preview.tours.find((entry) => entry.folder === choice.folder);
      if (group === undefined || shown === undefined) {
        throw new ApiError(ApiErrorCode.notFound, `No plans in the folder "${choice.folder}".`);
      }
      const byId = new Map(group.plans.map((plan) => [plan.id, plan]));
      const plans =
        choice.legs === undefined
          ? group.plans
          : choice.legs.flatMap((id) => {
              const plan = byId.get(id);
              return plan === undefined ? [] : [plan];
            });
      if (plans.length === 0) throw new ApiError(ApiErrorCode.badPlan, 'No legs to import.');
      const profileId = choice.profileId ?? shown.profileId ?? undefined;
      const profile =
        profileId === undefined ? undefined : await this.options.aircraftProfiles?.get(profileId);
      const previous =
        (choice.update ?? true) && shown.existing?.sameFolder === true
          ? await this.library().get(shown.existing.tourId)
          : undefined;
      const sourceFolder =
        preview.folder === null ? undefined : path.join(preview.folder, group.folder);
      const built = this.importedTour({
        plans: plans.map((plan) => ({ file: { name: plan.file }, plan: plan.plan })),
        aircraftClass:
          choice.aircraftClass ??
          profile?.aircraftClass ??
          shown.aircraftClass ??
          AircraftClassId.lightPiston,
        name: choice.name ?? previous?.name ?? shown.suggestedName,
        description: choice.description ?? previous?.description ?? shown.description,
        positioningGaps: choice.positioning ?? true,
        ...(sourceFolder === undefined ? {} : { sourceFolder }),
        ...(profile === undefined ? {} : { performance: await this.profileAircraft(profile.id) }),
      });
      const now = this.now();
      let tour: Tour =
        previous === undefined
          ? built.tour
          : {
              ...built.tour,
              id: previous.id,
              createdAt: previous.createdAt,
              favorite: previous.favorite,
              tags: previous.tags,
              plannedAt: previous.plannedAt,
              progress: keepProgress(previous.progress, built.tour.legs, now),
            };
      const flown =
        choice.markFlown === false ? [] : flownPlans(plans, entries).map((entry) => entry.entry);
      const firstDay = flown.map((entry) => entry.date).sort()[0];
      if (firstDay !== undefined) {
        // From the first flown day: earlier lines are not this tour's.
        const started = `${firstDay}T00:00:00.000Z`;
        const startedAt =
          tour.progress.startedAt !== null && tour.progress.startedAt < started
            ? tour.progress.startedAt
            : started;
        tour = matchLogbook({ ...tour, progress: { ...tour.progress, startedAt } }, flown, now);
      }
      if (previous === undefined) await this.library().create(tour);
      else await this.library().update(tour);
      results.push({
        folder: group.folder,
        tour: (await this.library().get(tour.id)) ?? tour,
        warnings: built.warnings,
        updated: previous !== undefined,
        flownLegs:
          tour.progress.completedLegs.length - (previous?.progress.completedLegs.length ?? 0),
      });
    }
    return { results };
  }

  /** A folder's preview, with the groups of plans it was made of. */
  private async planFolderPreview(
    input: PreviewPlanFolderInput,
  ): Promise<{ readonly preview: PlanFolderPreview; readonly groups: PlanFolderGroup[] }> {
    const { folder, name, groups } = await this.planFolder(input);
    const [listing, profiles, entries] = await Promise.all([
      this.library().list(),
      this.options.aircraftProfiles?.list() ?? Promise.resolve([]),
      this.options.logbookEntries?.() ?? Promise.resolve([]),
    ]);
    return {
      groups,
      preview: {
        folder,
        name,
        tours: groups.map((group) =>
          planFolderTour(group, { folder, tours: listing.tours, profiles, entries }),
        ),
      },
    };
  }

  /** The tours of a folder of plans, read from disk or from the files given. */
  private async planFolder(input: PreviewPlanFolderInput): Promise<{
    readonly folder: string | null;
    readonly name: string;
    readonly groups: PlanFolderGroup[];
  }> {
    const split = { splitAtAirports: input.splitAtAirports ?? true };
    if (input.folder !== undefined) {
      const folder = path.resolve(input.folder);
      const files = await readPlanFolder(folder);
      if (files.length === 0) {
        throw new ApiError(ApiErrorCode.notFound, `No files in the folder ${folder}.`);
      }
      const name = path.basename(folder);
      return { folder, name, groups: planFolderGroups(name, files, split) };
    }
    if (input.files === undefined) {
      throw new ApiError(ApiErrorCode.badPlan, 'Give a folder or its files.');
    }
    const name = input.name ?? '';
    return { folder: null, name, groups: planFolderGroups(name, input.files, split) };
  }

  /**
   * A tour from plans already read, one leg each, in the order flown (the
   * batch import picks and cuts them itself); see importLnmpln.
   */
  async importPlans(input: ImportedPlans): Promise<ImportPlansResult> {
    const { tour, warnings } = this.importedTour(input);
    await this.library().create(tour);
    return { tour: (await this.library().get(tour.id)) ?? tour, warnings };
  }

  /** The tour of plans, not saved; see importPlans. */
  private importedTour(input: ImportedPlans): ImportPlansResult {
    const { plans } = input;
    if (plans.length === 0) throw new ApiError(ApiErrorCode.badPlan, 'No plans to import.');
    const pool = this.options.airports.generatorPool();
    const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
    const notInXPlane = new Map<string, GeneratorAirport>();
    const ident = (
      point: {
        readonly ident: string;
        readonly name?: string | null;
        readonly latitude: number;
        readonly longitude: number;
      },
      fileName: string,
    ): string => {
      const typed = point.ident.trim();
      const placed = Number.isFinite(point.latitude) && Number.isFinite(point.longitude);
      for (const candidate of [typed, typed.toUpperCase()]) {
        const known = byIdent.get(candidate);
        // The same ident far from where the plan puts it is another airport
        // (an MSFS strip code that X-Plane gives to a field states away).
        if (known !== undefined && (!placed || greatCircleDistanceNm(point, known) <= SameIdentNm))
          return candidate;
      }
      let nearest: { airport: GeneratorAirport; distance: number } | undefined;
      for (const airport of pool) {
        const distance = placed ? greatCircleDistanceNm(point, airport) : Infinity;
        if (distance < (nearest?.distance ?? Infinity)) nearest = { airport, distance };
      }
      if (nearest !== undefined && nearest.distance <= AirportMatchRadiusNm) {
        return nearest.airport.ident;
      }
      // A field X-Plane does not have (an MSFS bush strip, or one closed
      // since): kept where the plan puts it, with a warning, to be added.
      const own = typed.toUpperCase();
      // An airport's code, not a note ("Airborne start", "Turn right").
      if (AirportCode.test(own) && placed) {
        notInXPlane.set(
          own,
          airportNotInXPlane({
            ident: own,
            name: cleanText(point.name ?? '') || own,
            latitude: point.latitude,
            longitude: point.longitude,
            isoCountry: nearest?.airport.isoCountry ?? null,
          }),
        );
        return own;
      }
      // A note where an airport should be ("Airborne start" over the sights):
      // the flight starts or ends at the nearest field.
      if (!AirportCode.test(own) && nearest !== undefined && nearest.distance <= NoteAirportNm) {
        return nearest.airport.ident;
      }
      // No position to keep it at (MSFS 2024 saves some airports by ident
      // alone): the batch import leaves it out.
      if (typed !== '') {
        throw new ApiError(
          ApiErrorCode.notFound,
          `No airport ${typed.toUpperCase()} in the database.`,
        );
      }
      throw new ApiError(
        ApiErrorCode.badPlan,
        `${fileName}: no airport within ${AirportMatchRadiusNm} NM of ` +
          `${point.latitude.toFixed(PositionDecimals)}, ${point.longitude.toFixed(PositionDecimals)}.`,
      );
    };
    const route: string[] = [];
    const waypoints = new Map<number, ReturnType<typeof planWaypoints>>();
    const warnings: ImportWarning[] = [];
    // Legs added where plans do not join up.
    const added = new Set<number>();
    for (const { file, plan } of plans) {
      const departure = ident(plan.departure, file.name);
      const last = route.at(-1);
      if (last === undefined) route.push(departure);
      else if (last !== departure) {
        // The added leg starts at the last stop.
        added.add(route.length - 1);
        route.push(departure);
        warnings.push({ code: ImportWarningCode.addedLeg, ident: departure });
      }
      waypoints.set(route.length - 1, planWaypoints(plan));
      route.push(ident(plan.destination, file.name));
    }
    const aircraft = AircraftClasses[input.aircraftClass];
    const rules = plans.every(({ plan }) => plan.flightRules === FlightRules.ifr)
      ? { ...defaultRules(false), flightRules: FlightRules.ifr }
      : plans.every(({ plan }) => plan.flightRules === FlightRules.vfr)
        ? { ...defaultRules(true), flightRules: FlightRules.vfr }
        : defaultRules(aircraft.visualRules);
    const at = this.now().toISOString();
    const first = plans.length === 1 ? planName(plans[0]?.file.name ?? '') : '';
    const name = input.name ?? (first === '' ? `${route[0]} – ${route.at(-1)}` : first);
    const skeleton = this.skeletonTour({
      name: cleanText(name),
      aircraft,
      rules,
      plannedAt: input.plannedAt ?? at,
      source: TourSource.import,
    });
    const aircraftSkeleton: Tour =
      input.performance === undefined
        ? skeleton
        : { ...skeleton, aircraft: { ...skeleton.aircraft, performance: input.performance } };
    // Other planners call every sight "POI": each gets an ident of its own.
    const paths = uniqueWaypoints(route.slice(1).map((_, index) => waypoints.get(index) ?? []));
    const routed = this.reroute(aircraftSkeleton, route, {
      added: route,
      paths: route.slice(1).map((_, index) => waypoints.get(index)),
      notInXPlane,
    });
    const tour: Tour = {
      ...routed,
      version: TourFormat.firstVersion,
      legs: routed.legs.map((leg, index) => ({
        ...leg,
        waypoints: paths[index] ?? [],
        ...(input.positioningGaps === true && added.has(index) ? { positioning: true } : {}),
      })),
      ...(input.description === undefined || input.description === ''
        ? {}
        : { description: input.description }),
      ...(input.sourceFolder === undefined ? {} : { sourceFolder: input.sourceFolder }),
      ...(input.origin === undefined
        ? {}
        : {
            origin: input.origin,
            author: { name: input.origin.author, source: TourSource.import },
          }),
    };
    return { tour, warnings };
  }

  // --- cycling grand tour routes (plan, section 22) ---------------------------

  private editions(): readonly CyclingEdition[] {
    return this.options.cyclingEditions ?? CyclingEditions;
  }

  /** The race editions known, each with its source; none is guessed. */
  listCyclingEditions(): { editions: CyclingEditionSummary[] } & WithProvenance {
    return {
      editions: this.editions().map((edition) => ({
        id: edition.id,
        race: edition.race,
        raceName: CyclingRaceNames[edition.race],
        format: raceFormat(edition),
        year: edition.year,
        stages: edition.stages.map((stage) => ({
          number: stage.number,
          date: stage.date,
          start: stage.start.name,
          finish: stage.finish.name,
          kind: stage.kind,
          km: stage.km,
          climbs: stage.climbs.map((climb) => climb.name),
        })),
        restDays: edition.restDays,
        sources: edition.sources,
      })),
      provenance: {
        kind: ProvenanceKind.sourced,
        sources: [
          ...new Set(this.editions().flatMap((edition) => edition.sources.map((s) => s.url))),
          'Wikidata (places of towns and climbs, CC0)',
          'OpenStreetMap contributors (places of some climbs, ODbL)',
        ],
        at: this.now().toISOString(),
      },
    };
  }

  /** The legs a race edition gives for an aircraft class; nothing is saved. */
  previewCyclingTour(input: CyclingTourInput): CyclingTourPreview {
    const { edition, plan } = this.cyclingPlan(input);
    const pool = new Map(
      this.options.airports.generatorPool().map((airport) => [airport.ident, airport]),
    );
    const stages = new Map(edition.stages.map((stage) => [stage.number, stage]));
    const place = (ident: string) => {
      const airport = pool.get(ident);
      return {
        ident,
        name: airport?.name ?? ident,
        latitude: airport?.latitude ?? 0,
        longitude: airport?.longitude ?? 0,
      };
    };
    return {
      edition: edition.id,
      legs: plan.legs.map((leg) => {
        const stage = leg.stage === null ? undefined : stages.get(leg.stage);
        const from = place(leg.from);
        const to = place(leg.to);
        return {
          from,
          to,
          stage: leg.stage,
          title: stage === undefined ? null : stageTitle(stage, raceFormat(edition)),
          climbs: leg.waypoints.map((waypoint) => ({
            name: waypoint.name ?? '',
            latitude: waypoint.latitude,
            longitude: waypoint.longitude,
          })),
          distanceNm: Math.round(pathDistanceNm(from, leg.waypoints, to)),
        };
      }),
      skipped: plan.skipped,
      circuits: plan.circuits,
      highPasses: plan.highPasses,
      provenance: this.calculated(),
    };
  }

  /** A tour of a race edition's stages, saved to the library. */
  async createCyclingTour(input: CyclingTourInput): Promise<TourResult> {
    const { edition, plan } = this.cyclingPlan(input);
    const tour = await this.saveCyclingLegs(
      input,
      edition,
      plan,
      plan.legs,
      undefined,
      input.plannedAt ?? this.now().toISOString(),
    );
    return { tour: (await this.library().get(tour.id)) ?? tour };
  }

  /**
   * A race edition flown in parts, one tour per race week (a rest day ends
   * a week), kept together as a grand tour of those tours.
   */
  async createCyclingWeeks(input: CyclingTourInput): Promise<GrandTourView> {
    const { edition, plan } = this.cyclingPlan(input);
    const weeks = raceWeeks(plan, edition);
    if (weeks.length === 0) this.noCyclingLegs();
    const raceName = cleanText(input.name ?? `${CyclingRaceNames[edition.race]} ${edition.year}`);
    const start = Date.parse(input.plannedAt ?? this.now().toISOString());
    const tourIds: string[] = [];
    for (const [index, legs] of weeks.entries()) {
      const tour = await this.saveCyclingLegs(
        input,
        edition,
        plan,
        legs,
        `${raceName}, week ${index + 1}`,
        new Date(start + index * WeekMs).toISOString(),
      );
      tourIds.push(tour.id);
    }
    const source = edition.sources[0];
    return this.createAuthoredGrandTour({
      name: raceName,
      tourIds,
      source: source?.name ?? raceName,
      ...(source === undefined ? {} : { url: source.url }),
    });
  }

  private noCyclingLegs(): never {
    throw new ApiError(
      ApiErrorCode.badEdit,
      'No stage has an airport for this aircraft near its start and finish.',
    );
  }

  /** Some legs of a planned edition as one tour of the library. */
  private async saveCyclingLegs(
    input: CyclingTourInput,
    edition: CyclingEdition,
    plan: CyclingPlan,
    legs: readonly CyclingLeg[],
    name: string | undefined,
    plannedAt: string,
  ): Promise<Tour> {
    if (legs.length === 0) this.noCyclingLegs();
    const aircraft = AircraftClasses[input.aircraftClass];
    const raceName = `${CyclingRaceNames[edition.race]} ${edition.year}`;
    const stages = new Map(edition.stages.map((stage) => [stage.number, stage]));
    const route = [legs[0]?.from ?? '', ...legs.map((leg) => leg.to)];
    const format = raceFormat(edition);
    const sources = edition.sources
      .map((source) => `${source.name} (${source.url}), read on ${source.checkedOn}`)
      .join('; ');
    const description = [
      format === RaceFormat.oneDay
        ? `The course of the ${raceName} from the air, from the airport nearest its start to the one nearest its finish. The course is approximate: its climbs, sectors and towns in race order, one ridden more than once only where it comes last.`
        : `The stages of the ${raceName}, one leg from the airport nearest each stage's start to the one nearest its finish, with the stage's climbs as points to pass.`,
      sources === ''
        ? ''
        : `${format === RaceFormat.oneDay ? 'Course' : 'Stages'}: ${sources}. Towns and climbs placed from Wikidata and OpenStreetMap (© OpenStreetMap contributors).`,
      edition.restDays.length === 0 ? '' : `Rest days: ${edition.restDays.join(', ')}.`,
    ]
      .filter((line) => line !== '')
      .join('\n\n');
    const skeleton = this.skeletonTour({
      name: cleanText(name ?? input.name ?? raceName),
      aircraft,
      rules: defaultRules(aircraft.visualRules),
      plannedAt,
      source: TourSource.generator,
      tags: ['cycling', edition.race],
      description,
    });
    const routed = this.reroute(skeleton, route, {
      added: route,
      paths: legs.map((leg) => leg.waypoints),
    });
    const tour: Tour = {
      ...routed,
      version: TourFormat.firstVersion,
      legs: routed.legs.map((leg, index) => {
        const planned = legs[index];
        const stage =
          planned?.stage === null || planned === undefined ? undefined : stages.get(planned.stage);
        return {
          ...leg,
          waypoints: planned?.waypoints ?? [],
          ...(planned?.stage === null ? { positioning: true } : {}),
          ...(stage === undefined
            ? {}
            : {
                booklet: {
                  en: stageBriefing(
                    stage,
                    planned as CyclingLeg,
                    format,
                    plan.highPasses.filter((pass) => pass.stage === stage.number),
                    {
                      from: routed.stops[index] as TourStop,
                      to: routed.stops[index + 1] as TourStop,
                    },
                  ),
                },
              }),
        };
      }),
    };
    await this.library().create(tour);
    return tour;
  }

  private cyclingPlan(input: CyclingTourInput): { edition: CyclingEdition; plan: CyclingPlan } {
    const edition = this.editions().find((entry) => entry.id === input.edition);
    if (edition === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No race edition ${input.edition}.`);
    }
    const plan = planCyclingEdition(
      edition,
      this.xplanePool(),
      AircraftClasses[input.aircraftClass],
      { stages: input.stages, landings: input.landings },
    );
    return { edition, plan };
  }

  // --- grand tours (plan, section 3.10) ---------------------------------------

  /** What a grand tour would be: airports, stages, distance and time; nothing is saved. */
  async previewGrandTour(input: GrandTourRequestInput): Promise<GrandTourPreview> {
    const request = grandTourRequest(input);
    needsArea(request);
    const plan = this.planGrand(request, await this.visitedAirports([]));
    return {
      request,
      ...plan,
      regions: this.namedRegions(plan.regions),
      provenance: this.calculated(),
    };
  }

  /** Plans a grand tour and saves each stage as a tour of the library. */
  async createGrandTour(input: CreateGrandTourInput): Promise<GrandTourView> {
    const library = this.grandLibrary();
    const request = grandTourRequest(input);
    needsArea(request);
    const plan = this.planGrand(
      request,
      await this.visitedAirports([]),
      undefined,
      input.plannedAt === undefined ? undefined : new Date(input.plannedAt),
    );
    if (plan.stages.length === 0) {
      throw new ApiError(
        ApiErrorCode.badGrandTour,
        plan.area.length === 0
          ? 'No airport matches the area and the filter.'
          : 'Every airport of the area is visited already.',
      );
    }
    const at = this.now().toISOString();
    const name = cleanText(
      input.name ??
        (request.countries.length === 0
          ? GrandTourWord
          : `${GrandTourWord} ${request.countries.join(', ')}`),
    );
    const id = this.newId();
    const stages = await this.saveStages(name, request, plan.stages, 1, input.plannedAt ?? at);
    const grandTour: GrandTour = {
      format: GrandTourFormat.name,
      formatVersion: GrandTourFormat.version,
      id,
      name,
      createdAt: at,
      updatedAt: at,
      request,
      targets: plan.area,
      unreachable: plan.unreachable,
      stages,
      replans: 0,
    };
    await library.save(grandTour);
    return this.grandView(grandTour);
  }

  /**
   * A grand tour of tours already in the library, flown in their order:
   * a route someone else laid out (a community tour round the world) cut
   * into stages. It keeps its route and is never planned again.
   */
  async createAuthoredGrandTour(input: {
    readonly name: string;
    readonly tourIds: readonly string[];
    readonly source: string;
    readonly url?: string | undefined;
  }): Promise<GrandTourView> {
    const grandTour: GrandTour = {
      ...(await this.grandTourOfTours(input.name, input.tourIds)),
      authored: {
        source: cleanText(input.source).slice(0, GrandTourLimit.maxSourceLength),
        ...(input.url === undefined ? {} : { url: input.url }),
      },
    };
    await this.grandLibrary().save(grandTour);
    return this.grandView(grandTour);
  }

  /**
   * A grand tour whose parts are the given tours, as they are: the
   * airports of their stops are its targets.
   */
  private async grandTourOfTours(
    name: string,
    tourIds: readonly string[],
    keep?: GrandTour,
  ): Promise<GrandTour> {
    const tours: Tour[] = [];
    for (const id of tourIds) {
      const tour = await this.library().get(id);
      if (tour === undefined) throw new ApiError(ApiErrorCode.noSuchTour, `No tour ${id}.`);
      tours.push(tour);
    }
    const first = tours[0];
    const lastStop = tours.at(-1)?.stops.at(-1);
    if (first === undefined || lastStop === undefined) {
      throw new ApiError(ApiErrorCode.badGrandTour, 'A grand tour needs at least one stage.');
    }
    const idents = tours.flatMap((tour) => tour.stops.map((stop) => stop.ident));
    const byCountry = new Map<string, number>();
    for (const tour of tours) {
      for (const stop of tour.stops) {
        if (stop.isoCountry !== null) {
          byCountry.set(stop.isoCountry, (byCountry.get(stop.isoCountry) ?? 0) + 1);
        }
      }
    }
    const countries = [...byCountry]
      .sort((a, b) => b[1] - a[1])
      .slice(0, GrandTourLimit.maxCountries)
      .map(([code]) => code);
    const longest = Math.max(...tours.map((tour) => tour.legs.length));
    const start = first.stops[0]?.ident ?? lastStop.ident;
    const at = this.now().toISOString();
    return {
      format: GrandTourFormat.name,
      formatVersion: GrandTourFormat.version,
      id: keep?.id ?? this.newId(),
      name: cleanText(name).slice(0, GrandTourLimit.maxNameLength),
      createdAt: keep?.createdAt ?? at,
      updatedAt: at,
      request: {
        countries,
        regions: [],
        aircraftClass: first.aircraft.classId,
        start,
        returnHome: lastStop.ident === start,
        stageLegs: Math.min(
          Math.max(longest, GrandTourLimit.minStageLegs),
          GrandTourLimit.maxStageLegs,
        ),
        skipVisited: false,
        onlyInstalledScenery: false,
        avoidHubs: false,
        allowClosed: true,
        allowMilitary: true,
      },
      targets: [...new Set(idents)],
      unreachable: [],
      stages: tours.map((tour, index) => ({
        number: index + 1,
        tourId: tour.id,
        idents: tour.stops.map((stop) => stop.ident),
      })),
      replans: 0,
    };
  }

  /** The grand tour made of a series' tours, if it has one. */
  private async seriesGrandTour(seriesId: string): Promise<GrandTour | undefined> {
    if (this.options.grandTours === undefined) return undefined;
    for (const summary of await this.grandLibrary().list()) {
      if (summary.series !== seriesId) continue;
      return this.grandLibrary().get(summary.id);
    }
    return undefined;
  }

  /**
   * Keeps the series' grand tour in step with its tours: made with the
   * first kept tour, its parts the series' tours still in the library.
   */
  private async syncSeriesGrandTour(series: Series): Promise<void> {
    if (this.options.grandTours === undefined) return;
    const kept: string[] = [];
    for (const ref of series.tours) {
      if ((await this.library().get(ref.tourId)) !== undefined) kept.push(ref.tourId);
    }
    const existing = await this.seriesGrandTour(series.id);
    if (kept.length === 0) {
      if (existing !== undefined) await this.grandLibrary().remove(existing.id, this.now());
      return;
    }
    const grandTour: GrandTour = {
      ...(await this.grandTourOfTours(series.name, kept, existing)),
      series: { id: series.id },
    };
    await this.grandLibrary().save(grandTour);
  }

  /** The whole grand tour in one `.xtour`: each part's tour package inside. */
  async exportGrandTourPackage(
    input: GrandTourIdInput,
  ): Promise<{ name: string; bytes: Uint8Array }> {
    const grandTour = await this.grandTour(input.id);
    const stages = new Map<number, Uint8Array>();
    const until = Date.now() + GroundLookupMs;
    for (const stage of grandTour.stages) {
      try {
        stages.set(stage.number, (await this.exportPackage({ id: stage.tourId }, until)).bytes);
      } catch (error) {
        if (error instanceof ApiError && error.code === ApiErrorCode.noSuchTour) {
          throw new ApiError(
            ApiErrorCode.badGrandTour,
            `Part ${stage.number} is no longer in the library; re-plan the grand tour first.`,
          );
        }
        throw error;
      }
    }
    return {
      name: `${fileSlug(grandTour.name) || GrandTourWord}.xtour`,
      bytes: writeGrandTourPackage(grandTour, stages, this.now()),
    };
  }

  /**
   * Reads a whole grand tour's package (PackageError when it is refused):
   * every part goes into the library as a tour import would, and the grand
   * tour names the tours that came of them. Nothing is written until the
   * whole package has passed its checks.
   */
  async importGrandTourPackage(bytes: Uint8Array): Promise<ImportGrandTourResult> {
    const library = this.grandLibrary();
    const read = readGrandTourPackage(bytes);
    const existing = await library.get(read.grandTour.id);
    const stages: { number: number; result: ImportTourResult }[] = [];
    for (const stage of read.stages) {
      stages.push({ number: stage.number, result: await this.importPackage(stage.bytes) });
    }
    const tourIds = new Map(stages.map((stage) => [stage.number, stage.result.tour.id]));
    const at = this.now().toISOString();
    const grandTour: GrandTour = {
      ...read.grandTour,
      id: existing === undefined ? read.grandTour.id : this.newId(),
      name: cleanText(read.grandTour.name),
      updatedAt: existing === undefined ? read.grandTour.updatedAt : at,
      stages: read.grandTour.stages.map((stage) => ({
        ...stage,
        tourId: tourIds.get(stage.number) ?? stage.tourId,
      })),
    };
    await library.save(grandTour);
    return {
      view: await this.grandView(grandTour),
      action: existing === undefined ? ImportAction.created : ImportAction.copied,
      stages,
    };
  }

  // --- events (plan, section 3.9) ---------------------------------------------

  /** Built-in and own events not over yet, soonest first; `all` keeps past ones too. */
  async listEvents(all = false): Promise<{ readonly events: readonly CatalogEvent[] }> {
    const own = (await this.options.ownEvents?.list()) ?? [];
    const events = [...EventCatalog, ...own];
    return {
      events: all ? sortedEvents(events) : upcomingEvents(events, this.now()),
    };
  }

  async addEvent(input: AddEventInput): Promise<CatalogEvent> {
    const library = this.eventLibrary();
    const own = await library.list();
    if (own.length >= MaxOwnEvents) {
      throw new ApiError(ApiErrorCode.badEvent, `At most ${MaxOwnEvents} own events.`);
    }
    const event: CatalogEvent = {
      id: this.newId(),
      name: cleanText(input.name),
      ident: input.ident.trim().toUpperCase(),
      ...(input.startDate === undefined ? {} : { startDate: input.startDate }),
      ...(input.endDate === undefined ? {} : { endDate: input.endDate }),
      recurrence: cleanText(input.recurrence),
      url: input.url,
      ...(input.arrivalUrl === undefined ? {} : { arrivalUrl: input.arrivalUrl }),
      ...(input.alternates === undefined ? {} : { alternates: input.alternates }),
      source: null,
    };
    await library.save([...own, event]);
    return event;
  }

  async removeEvent(input: EventIdInput): Promise<RemoveTourResult> {
    const library = this.eventLibrary();
    const own = await library.list();
    if (!own.some((event) => event.id === input.id)) {
      throw new ApiError(ApiErrorCode.notFound, `No own event ${input.id}.`);
    }
    await library.save(own.filter((event) => event.id !== input.id));
    return { id: input.id, movedToTrash: false };
  }

  /**
   * A fly-in group: the same event tour from each base, saved as tours
   * that share the tag `fly-in: <event>`. A base that gives no route is
   * reported, the others are kept.
   */
  async planFlyIn(input: PlanFlyInInput): Promise<FlyInResult> {
    const { event, destination } = input.request;
    if (event === undefined || destination === undefined) {
      throw new ApiError(
        ApiErrorCode.badEvent,
        'A fly-in group needs the event and its airport as the destination.',
      );
    }
    const bases = [...new Set(input.bases.map((base) => base.trim().toUpperCase()))];
    const target = destination.trim().toUpperCase();
    const name = cleanText(event.name);
    const tag = `fly-in: ${name}`.slice(0, TourLimit.maxTagLength);
    const tours: FlyInResult['tours'][number][] = [];
    const failed: FlyInResult['failed'][number][] = [];
    for (const base of bases) {
      if (base === target) {
        failed.push({ base, reason: 'The base is the event airport.' });
        continue;
      }
      try {
        const result = this.generateCandidates({
          ...input.request,
          topology: RouteTopology.pointToPoint,
          departure: base,
        });
        const best = result.candidates[0];
        if (best === undefined) {
          failed.push({ base, reason: result.problem ?? 'No route.' });
          continue;
        }
        const library = this.library();
        const tour = tourFromCandidate(best, result.request, 1, {
          id: this.newId(),
          name: `${name} from ${base}`.slice(0, TourLimit.maxNameLength),
          now: this.now(),
          provenance: this.tourProvenance(),
          tags: [tag],
        });
        await library.create(await this.ifrIfInstrument(tour));
        tours.push({ base, tourId: tour.id, name: tour.name });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code === ApiErrorCode.noTourStore) throw error;
        failed.push({ base, reason: error.message });
      }
    }
    return { tag, tours, failed };
  }

  // --- airline routes (plan, section 22.1) -----------------------------------

  private airlineSource(
    historic = false,
    schedules = false,
    kind: ScheduleKind = ScheduleKind.randomFlightDatabase,
  ): AirlineSourceInfo {
    if (schedules && kind === ScheduleKind.openSky) {
      return {
        name: OpenSkySource.name,
        site: OpenSkySource.site,
        license: "OpenSky Network's terms, the pilot's own download",
        caveat: OpenSkySourceCaveat,
        historic: false,
        schedules: true,
        scheduleKind: kind,
      };
    }
    if (schedules) {
      return {
        name: ScheduleSource.name,
        site: ScheduleSource.site,
        license: "The pilot's own file",
        caveat: ScheduleSourceCaveat,
        historic: false,
        schedules: true,
        scheduleKind: kind,
      };
    }
    return historic
      ? {
          name: OpenFlightsSource.name,
          site: OpenFlightsSource.site,
          license: OpenFlightsSource.license,
          caveat: HistoricSourceCaveat,
          historic: true,
        }
      : {
          name: VrsSource.name,
          site: VrsSource.site,
          license: VrsSource.license,
          caveat: AirlineSourceCaveat,
          historic: false,
        };
  }

  private scheduleData(): ScheduleData {
    if (this.options.scheduleData === undefined) {
      throw new ApiError(ApiErrorCode.noAirlineData, 'Airline schedules are not available here.');
    }
    return this.options.scheduleData;
  }

  /**
   * Reads the pilot's Random Flight Database file (its archive or one of its
   * databases) in place of the schedules read before; answers their airlines.
   */
  async importSchedules(input: ImportSchedulesInput): Promise<AirlineSearchResult> {
    const report = this.options.onScheduleProgress ?? (() => undefined);
    try {
      await this.scheduleData().import(input.file, await this.knownAirlines(), report);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        ApiErrorCode.noSchedules,
        error instanceof NoSchedulesError
          ? error.message
          : `${input.file} could not be read: ${(error as Error).message}`,
      );
    } finally {
      report({ stage: ScheduleImportStage.done });
    }
    return this.searchSchedules('', '', '');
  }

  /** An airline tour's timetable from the schedules: undefined when the tour is not from them. */
  private async scheduleTimetable(
    input: Pick<AirlineTourInput, 'code' | 'schedules' | 'historic' | 'sources'>,
  ): Promise<Pick<Timetable, 'lines' | 'timeBasis' | 'currency'> | undefined> {
    const code = tourSources(input).schedules;
    if (code === undefined) return undefined;
    const schedules = this.scheduleData();
    const flights = await schedules.flights(code);
    if (flights === undefined) return undefined;
    const timeBasis = (await schedules.list())?.timeBasis ?? TimeBasis.local;
    return { lines: scheduleTimetableLines(flights), timeBasis, currency: null };
  }

  /**
   * The airlines the app knows by ICAO code, to name OpenSky's callsigns:
   * the downloaded current list, with the historic one's country; empty
   * when neither was downloaded.
   */
  private async knownAirlines(): Promise<Map<string, KnownAirline>> {
    const data = this.options.airlineData;
    const known = new Map<string, KnownAirline>();
    if (data === undefined) return known;
    const historic = (await data.historicAirlines()).airlines;
    const countries = new Map(historic.map((airline) => [airline.icao, airline.country]));
    for (const airline of historic) {
      if (airline.icao !== '' && !known.has(airline.icao)) {
        known.set(airline.icao, {
          name: airline.name,
          iata: airline.iata,
          country: airline.country,
        });
      }
    }
    // The current list's names win: they are the newer.
    for (const airline of (await data.airlines()).airlines) {
      if (airline.icao === '') continue;
      known.set(airline.icao, {
        name: airline.name,
        iata: airline.iata,
        country: airline.country ?? countries.get(airline.icao),
      });
    }
    return known;
  }

  private airlines(): AirlineData {
    if (this.options.airlineData === undefined) {
      throw new ApiError(ApiErrorCode.noAirlineData, 'Airline routes are not available here.');
    }
    return this.options.airlineData;
  }

  /**
   * Airlines by code (exact first) or by name; nothing before the list is
   * downloaded. With no words, those already opened come first. Each gives
   * its country where the data says, and its base and number of routes: from
   * its own routes once downloaded, else from OpenFlights as of 2014. A
   * country or a base keeps only the airlines with it.
   */
  async searchAirlines(
    input: Pick<SearchAirlinesInput, 'query' | 'historic'> &
      Partial<
        Pick<
          SearchAirlinesInput,
          | 'country'
          | 'base'
          | 'schedules'
          | 'withRoutes'
          | 'sort'
          | 'descending'
          | 'language'
          | 'limit'
          | 'merged'
          | 'source'
        >
      >,
  ): Promise<AirlineSearchResult> {
    const order: AirlineOrder = {
      sort: input.sort ?? AirlineSort.none,
      descending: input.descending ?? false,
      language: input.language ?? 'en',
      limit: input.limit ?? ApiLimit.maxAirlineResults,
    };
    const country = input.country ?? '';
    const base = input.base?.toUpperCase() ?? '';
    // The current list knows an airline's routes only once it is opened: there no airline is
    // left out for having none known. The historic list and the schedules know them all.
    const withRoutes =
      (input.withRoutes ?? false) &&
      (input.historic || input.schedules === true || input.merged === true);
    if (input.merged === true) {
      return this.searchMergedAirlines(
        input.query,
        input.source ?? '',
        country,
        base,
        withRoutes,
        order,
      );
    }
    if (input.schedules === true) {
      return this.searchSchedules(input.query, country, base, withRoutes, order);
    }
    const data = this.airlines();
    const historicList = await data.historicAirlines();
    const { fetchedAt, airlines } = input.historic ? historicList : await data.airlines();
    const kept = input.historic ? new Set<string>() : await data.keptRouteCodes();
    const query = input.query.trim().toUpperCase();
    const byCode = (airline: Airline): boolean =>
      airline.code === query || airline.icao === query || airline.iata === query;
    const matched =
      query === ''
        ? [...airlines].sort(
            (a, b) => browseRank(a, kept) - browseRank(b, kept) || a.name.localeCompare(b.name),
          )
        : [
            ...airlines.filter(byCode),
            ...airlines.filter(
              (airline) => !byCode(airline) && airline.name.toUpperCase().includes(query),
            ),
          ];
    return this.airlineSearchResult(
      fetchedAt,
      this.airlineSource(input.historic),
      await this.listedAirlines(matched, input.historic, kept),
      country,
      base,
      withRoutes,
      order,
    );
  }

  /**
   * The airlines of today's list or of 2014's as the list shows them: the
   * country, and the base and routes from their own routes once kept, else
   * OpenFlights' of 2014, else the hub Wikidata names.
   */
  private async listedAirlines(
    airlines: readonly Airline[],
    historicList: boolean,
    kept: ReadonlySet<string>,
  ): Promise<ListedAirline[]> {
    const data = this.airlines();
    const historicAirlines = (await data.historicAirlines()).airlines;
    // The current list names no country and no base: OpenFlights does, as of 2014.
    const historicByIcao = new Map(
      historicAirlines.flatMap((airline) =>
        airline.icao === '' ? [] : [[airline.icao, airline] as const],
      ),
    );
    const historicFacts = await data.historicFacts();
    const wikidataHubs = await data.hubs();
    const ownFacts = new Map(
      await Promise.all(
        airlines
          .filter((airline) => kept.has(airline.code))
          .map(async (airline) => {
            const flights = (await data.routes(airline.code))?.flights ?? [];
            return [airline.code, airlineFacts(flights)] as const;
          }),
      ),
    );
    const listed = (airline: Airline): ListedAirline => {
      const { code, name, icao, iata } = airline;
      const historic = historicList ? airline : historicByIcao.get(icao);
      const country = airline.country ?? historic?.country;
      const own = ownFacts.get(code);
      const old = historic === undefined ? undefined : historicFacts.get(historic.code);
      const facts = own ?? old;
      // No base from routes: the airline's hub on Wikidata, when it names one.
      const hubs = facts?.base === undefined ? wikidataHubsOf(airline, wikidataHubs) : undefined;
      return {
        code,
        name,
        icao,
        iata,
        ...(country === undefined ? {} : { country }),
        ...(facts === undefined
          ? {}
          : {
              routes: facts.routes,
              ...(facts.base === undefined ? {} : { base: facts.base }),
              ...(own === undefined && !historicList ? { factsOf2014: true } : {}),
            }),
        ...(hubs?.[0] === undefined ? {} : { base: hubs[0], hubs, baseOfWikidata: true }),
      };
    };
    return airlines.map(listed);
  }

  /**
   * The three sources as one list (plan, section 22.1): each airline once,
   * with its code in each source that has it. A source not downloaded or
   * read yet adds nothing. With no words the airlines with most routes come
   * first.
   */
  private async searchMergedAirlines(
    rawQuery: string,
    source: '' | AirlineListSource,
    country: string,
    base: string,
    withRoutes: boolean,
    order: AirlineOrder,
  ): Promise<AirlineSearchResult> {
    const data = this.options.airlineData;
    const current = data === undefined ? undefined : await data.airlines().catch(() => undefined);
    const historic =
      data === undefined ? undefined : await data.historicAirlines().catch(() => undefined);
    const schedules = await this.options.scheduleData?.list().catch(() => undefined);
    const kept = data === undefined ? new Set<string>() : await data.keptRouteCodes();
    const boards = [...(await this.boardFlights()).entries()].map(([code, lines]) => ({
      code,
      routes: new Set(lines.map((line) => [line.from, line.to].sort().join('-'))).size,
    }));
    const merged = mergeAirlineLists({
      boards,
      current:
        current === undefined || current.airlines.length === 0
          ? []
          : await this.listedAirlines(current.airlines, false, kept),
      schedules: (schedules?.airlines ?? []).map(
        ({ code, name, icao, iata, country: where, base: hub, routes }) => ({
          code,
          name,
          icao,
          iata,
          routes,
          ...(where === undefined ? {} : { country: where }),
          ...(hub === undefined ? {} : { base: hub }),
        }),
      ),
      historic:
        historic === undefined || historic.airlines.length === 0
          ? []
          : await this.listedAirlines(historic.airlines, true, new Set()),
    });
    const query = rawQuery.trim().toUpperCase();
    const byCode = (airline: MergedAirline): boolean =>
      airline.icao === query ||
      airline.iata === query ||
      Object.values(airline.sources).includes(query);
    const ofSource = merged.filter(
      (airline) => source === '' || airline.sources[source] !== undefined,
    );
    const matched =
      query === ''
        ? [...ofSource].sort(
            (a, b) => (b.routes ?? -1) - (a.routes ?? -1) || a.name.localeCompare(b.name),
          )
        : [
            ...ofSource.filter(byCode),
            ...ofSource.filter(
              (airline) => !byCode(airline) && airline.name.toUpperCase().includes(query),
            ),
          ];
    const dates = {
      current: current?.fetchedAt ?? null,
      historic: historic?.fetchedAt ?? null,
      schedules: schedules?.importedAt ?? null,
    };
    const latest = [dates.current, dates.historic, dates.schedules]
      .filter((date): date is string => date !== null)
      .sort()
      .at(-1);
    const result = await this.airlineSearchResult(
      latest ?? null,
      this.airlineSource(false),
      matched,
      country,
      base,
      withRoutes,
      order,
    );
    return {
      ...result,
      sourceDates: {
        ...dates,
        ...(schedules === undefined ? {} : { scheduleKind: schedules.kind }),
      },
    };
  }

  /** The pilot's own schedules searched as the airline list is. */
  private async searchSchedules(
    rawQuery: string,
    country: string,
    base: string,
    withRoutes = false,
    order: AirlineOrder = UnsortedAirlines,
  ): Promise<AirlineSearchResult> {
    const list = await this.scheduleData().list();
    const airlines = list?.airlines ?? [];
    const kind = list?.kind ?? ScheduleKind.randomFlightDatabase;
    const query = rawQuery.trim().toUpperCase();
    const byCode = (airline: Airline): boolean =>
      airline.code === query || airline.icao === query || airline.iata === query;
    const matched =
      query === ''
        ? [...airlines].sort((a, b) => b.flights - a.flights || a.name.localeCompare(b.name))
        : [
            ...airlines.filter(byCode),
            ...airlines.filter(
              (airline) => !byCode(airline) && airline.name.toUpperCase().includes(query),
            ),
          ];
    return this.airlineSearchResult(
      list?.importedAt ?? null,
      this.airlineSource(false, true, kind),
      matched.map(({ code, name, icao, iata, country: where, base: hub, routes }) => ({
        code,
        name,
        icao,
        iata,
        routes,
        ...(where === undefined ? {} : { country: where }),
        ...(hub === undefined ? {} : { base: hub }),
      })),
      country,
      base,
      withRoutes,
      order,
    );
  }

  /**
   * An airline's country, in one English spelling: the list's own, else
   * OpenFlights' by ICAO code (by IATA code for an airline with none), else
   * the country of its base or of a hub.
   */
  private async airlineCountries(): Promise<(airline: ListedAirline) => string | undefined> {
    const data = this.options.airlineData;
    const historic =
      data === undefined
        ? []
        : (await data.historicAirlines().catch(() => ({ airlines: [] }))).airlines;
    const byIcao = new Map<string, string>();
    const byIata = new Map<string, string>();
    for (const airline of historic) {
      if (airline.country === undefined) continue;
      if (airline.icao !== '' && !byIcao.has(airline.icao))
        byIcao.set(airline.icao, airline.country);
      if (airline.iata !== '' && !byIata.has(airline.iata))
        byIata.set(airline.iata, airline.country);
    }
    const airportCountry = (ident: string): string | undefined => {
      const iso = this.options.airports.airport(ident)?.isoCountry;
      return iso === null || iso === undefined ? undefined : englishNameOfCountryCode(iso);
    };
    return (airline) => {
      const named =
        airline.country ??
        (airline.icao === '' ? byIata.get(airline.iata) : byIcao.get(airline.icao));
      if (named !== undefined) return englishCountryName(named);
      for (const ident of [airline.base, ...(airline.hubs ?? [])]) {
        const where = ident === undefined ? undefined : airportCountry(ident);
        if (where !== undefined) return where;
      }
      return undefined;
    };
  }

  /** A search's answer: filtered by country and base, a page of it, and the countries. */
  private async airlineSearchResult(
    fetchedAt: string | null,
    source: AirlineSourceInfo,
    listed: readonly ListedAirline[],
    country: string,
    base: string,
    withRoutes: boolean,
    order: AirlineOrder = UnsortedAirlines,
  ): Promise<AirlineSearchResult> {
    const countryOf = await this.airlineCountries();
    const every = listed.map((airline) => {
      const where = countryOf(airline);
      return where === undefined ? airline : { ...airline, country: where };
    });
    // Only with routes: the airlines with none are left out, of the countries' counts too.
    const all = withRoutes ? every.filter((airline) => (airline.routes ?? 0) > 0) : every;
    const countryCounts = new Map<string, number>();
    for (const airline of all) {
      if (airline.country !== undefined) {
        countryCounts.set(airline.country, (countryCounts.get(airline.country) ?? 0) + 1);
      }
    }
    const found = all.filter(
      (airline) =>
        (country === '' || airline.country === country) &&
        (base === '' || airline.base === base || (airline.hubs ?? []).includes(base)),
    );
    return {
      fetchedAt,
      source,
      total: found.length,
      airlines: sortAirlines(found, order.sort, order.descending, order.language).slice(
        0,
        order.limit,
      ),
      countries: [...countryCounts]
        .map(([country, count]) => ({ country, count }))
        .sort((a, b) => a.country.localeCompare(b.country)),
    };
  }

  /** Downloads the airline list again. */
  async refreshAirlines(
    input: RefreshAirlinesInput = { historic: false },
  ): Promise<AirlineSearchResult> {
    try {
      if (input.historic) await this.airlines().refreshHistoric();
      else await this.airlines().refreshAirlines();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        ApiErrorCode.noAirlineData,
        `The airline list could not be downloaded: ${(error as Error).message}`,
      );
    }
    return this.searchAirlines({ query: '', historic: input.historic });
  }

  /**
   * An airline's routes for an aircraft class: downloaded the first time
   * (or with `refresh`), the hubs, and why the class cannot fly a route.
   */
  async airlineNetwork(input: AirlineNetworkInput): Promise<AirlineNetworkResult> {
    if (input.sources !== undefined) return this.mergedNetwork(input, input.sources);
    const code = input.code.toUpperCase();
    if (input.schedules) {
      const schedules = this.scheduleData();
      const list = await schedules.list();
      const found = list?.airlines.find((entry) => entry.code === code);
      const flights = await schedules.flights(code);
      if (list === undefined || found === undefined || flights === undefined) {
        throw new ApiError(ApiErrorCode.noAirlineRoutes, `The schedules have no airline ${code}.`);
      }
      return this.networkResult(
        { code: found.code, name: found.name, icao: found.icao, iata: found.iata },
        { fetchedAt: list.importedAt, flights: scheduleNetworkFlights(flights) },
        this.airlineSource(false, true, list.kind),
        input,
      );
    }
    const data = this.airlines();
    const list = input.historic ? await data.historicAirlines() : await data.airlines();
    const found = list.airlines.find((entry) => entry.code === code);
    const airline =
      found === undefined
        ? { code, name: code, icao: '', iata: '' }
        : { code: found.code, name: found.name, icao: found.icao, iata: found.iata };
    if (input.historic) {
      // The historic files hold every airline: downloaded together, from the search.
      if (input.refresh) await this.refreshAirlines({ historic: true });
    }
    let kept = input.historic
      ? await data.historicRoutes(code)
      : input.refresh
        ? undefined
        : await data.routes(code);
    if (kept === undefined && input.historic) {
      throw new ApiError(
        ApiErrorCode.noAirlineData,
        `${OpenFlightsSource.name} has no routes for ${code}; download the historic airlines first.`,
      );
    }
    if (kept === undefined) {
      try {
        kept = await data.refreshRoutes(code);
      } catch (error) {
        throw new ApiError(
          error instanceof NoAirlineRoutesError
            ? ApiErrorCode.noAirlineRoutes
            : ApiErrorCode.noAirlineData,
          (error as Error).message,
        );
      }
    }
    const result = this.networkResult(airline, kept, this.airlineSource(input.historic), input);
    // Routes added from another source say where they come from.
    const addition = AirlineRouteAdditions.find((entry) => entry.icao === airline.icao);
    return addition === undefined ? result : { ...result, addedFrom: addition.source };
  }

  /**
   * An airline's routes from every source that has it, each route with the
   * sources that have it: the schedules, today's routes, and 2014's when
   * asked for or when the airline is in no other source.
   */
  private async mergedNetwork(
    input: AirlineNetworkInput,
    sources: AirlineSources,
  ): Promise<AirlineNetworkResult> {
    const parts: {
      source: AirlineListSource;
      info: AirlineSourceInfo;
      fetchedAt: string;
      flights: readonly AirlineFlight[];
      boards?: readonly BoardRef[];
    }[] = [];
    let airline: Airline | undefined;
    if (sources.schedules !== undefined) {
      const schedules = this.scheduleData();
      const list = await schedules.list();
      const found = list?.airlines.find((entry) => entry.code === sources.schedules);
      const flights = await schedules.flights(sources.schedules);
      if (list !== undefined && found !== undefined && flights !== undefined) {
        airline = { code: found.code, name: found.name, icao: found.icao, iata: found.iata };
        parts.push({
          source: AirlineListSource.schedules,
          info: this.airlineSource(false, true, list.kind),
          fetchedAt: list.importedAt,
          flights: scheduleNetworkFlights(flights),
        });
      }
    }
    let addedFrom: AirlineNetworkResult['addedFrom'];
    if (sources.current !== undefined) {
      const data = this.airlines();
      const code = sources.current;
      const found = (await data.airlines()).airlines.find((entry) => entry.code === code);
      if (found !== undefined) {
        airline = { code: found.code, name: found.name, icao: found.icao, iata: found.iata };
      }
      let kept = input.refresh ? undefined : await data.routes(code);
      if (kept === undefined) {
        try {
          kept = await data.refreshRoutes(code);
        } catch (error) {
          // No routes today is no error while another source has some.
          if (!(error instanceof NoAirlineRoutesError)) {
            throw new ApiError(ApiErrorCode.noAirlineData, (error as Error).message);
          }
        }
      }
      if (kept !== undefined) {
        parts.push({
          source: AirlineListSource.current,
          info: this.airlineSource(false),
          fetchedAt: kept.fetchedAt,
          flights: kept.flights,
        });
      }
      addedFrom = AirlineRouteAdditions.find((entry) => entry.icao === found?.icao)?.source;
    }
    const only2014 = sources.current === undefined && sources.schedules === undefined;
    if (sources.historic !== undefined && (input.with2014 || only2014)) {
      const data = this.airlines();
      const kept = await data.historicRoutes(sources.historic);
      if (airline === undefined) {
        const found = (await data.historicAirlines()).airlines.find(
          (entry) => entry.code === sources.historic,
        );
        if (found !== undefined) {
          airline = { code: found.code, name: found.name, icao: found.icao, iata: found.iata };
        }
      }
      if (kept !== undefined) {
        parts.push({
          source: AirlineListSource.historic,
          info: this.airlineSource(true),
          fetchedAt: kept.fetchedAt,
          flights: kept.flights,
        });
      }
    }
    const departures: RouteDeparture[] = [];
    if (sources.schedules !== undefined) {
      const schedules = this.scheduleData();
      const utc = (await schedules.list())?.kind === ScheduleKind.openSky;
      for (const flight of (await schedules.flights(sources.schedules)) ?? []) {
        departures.push({
          from: flight.from,
          to: flight.to,
          flightNumber: flight.flightNumber,
          days: flight.days,
          departs: flight.departs,
          ...(utc ? { utc } : {}),
        });
      }
    }
    if (sources.board !== undefined) {
      const board = (await this.boardFlights()).get(sources.board) ?? [];
      if (board.length > 0) {
        const titles = [...new Set(board.map((line) => line.title))];
        const boards = [...new Map(board.map((line) => [line.title, line.board])).values()];
        parts.push({
          source: AirlineListSource.board,
          info: {
            name:
              titles.slice(0, MaxBoardTitles).join('; ') +
              (titles.length > MaxBoardTitles ? '; …' : ''),
            site: '',
            license: "The boards that come with the app and the pilot's own timetables",
            caveat:
              'Flights read from airport boards and timetables, by the airline code in the flight number.',
            historic: false,
          },
          boards,
          fetchedAt:
            board
              .map((line) => line.updatedAt)
              .sort()
              .at(-1) ?? '',
          flights: board.map((line) => ({
            callsign: line.flightNumber,
            airports: [line.from, line.to],
          })),
        });
        for (const line of board) {
          if (line.departs !== null) {
            departures.push({
              from: line.from,
              to: line.to,
              flightNumber: line.flightNumber,
              days: line.days,
              departs: line.departs,
              board: line.board,
              ...(line.utc ? { utc: true } : {}),
            });
          }
        }
      }
    }
    if (parts.length === 0) {
      throw new ApiError(
        ApiErrorCode.noAirlineRoutes,
        `No source has routes for ${input.code.toUpperCase()}.`,
      );
    }
    const code = input.code.toUpperCase();
    const result = this.networkResult(
      airline ?? { code, name: code, icao: '', iata: '' },
      {
        fetchedAt:
          parts
            .map((part) => part.fetchedAt)
            .sort()
            .at(-1) ?? '',
        flights: parts.flatMap((part) => part.flights),
      },
      parts[0]?.info ?? this.airlineSource(false),
      input,
    );
    const keys = parts.map(
      (part) =>
        [
          part.source,
          new Set(airlinePairs(part.flights).map((pair) => `${pair.from}-${pair.to}`)),
        ] as const,
    );
    return {
      ...result,
      routes: result.routes.map((route) => {
        const flights = departures.filter(
          (flight) =>
            (flight.from === route.from && flight.to === route.to) ||
            (flight.from === route.to && flight.to === route.from),
        );
        return {
          ...route,
          sources: keys
            .filter(([, pairs]) => pairs.has(`${route.from}-${route.to}`))
            .map(([source]) => source),
          ...(flights.length === 0 ? {} : { departures: uniqueDepartures(flights) }),
        };
      }),
      parts: parts.map(({ source, info, fetchedAt, boards }) => ({
        source,
        info,
        fetchedAt,
        ...(boards === undefined ? {} : { boards }),
      })),
      has2014: sources.historic !== undefined && !only2014,
      ...(addedFrom === undefined ? {} : { addedFrom }),
    };
  }

  /**
   * The flights of the airport boards and the pilot's own timetables by the
   * airline code in their numbers: only lines with both airports known.
   */
  private async boardFlights(): Promise<
    Map<
      string,
      {
        readonly from: string;
        readonly to: string;
        readonly flightNumber: string;
        readonly days: readonly number[];
        readonly departs: string | null;
        readonly title: string;
        readonly board: BoardRef;
        readonly utc: boolean;
        readonly updatedAt: string;
      }[]
    >
  > {
    const byCode = new Map<
      string,
      {
        from: string;
        to: string;
        flightNumber: string;
        days: readonly number[];
        departs: string | null;
        title: string;
        board: BoardRef;
        utc: boolean;
        updatedAt: string;
      }[]
    >();
    const timetables = (await this.options.timetables?.list().catch(() => [])) ?? [];
    // The latest season first: its board is named first.
    const ordered = [...timetables].sort(
      (a, b) => (builtInBoard(b.id)?.year ?? 0) - (builtInBoard(a.id)?.year ?? 0),
    );
    for (const timetable of ordered) {
      const board: BoardRef = builtInBoard(timetable.id) ?? { title: timetable.title };
      for (const line of timetable.lines) {
        const code = flightAirlineCode(line.flightNumber ?? '');
        if (code === undefined || line.fromIdent === null || line.toIdent === null) continue;
        if (line.fromIdent === line.toIdent) continue;
        const list = byCode.get(code) ?? [];
        list.push({
          from: line.fromIdent,
          to: line.toIdent,
          flightNumber: (line.flightNumber ?? '').replace(/\s+/gu, ''),
          days: parseDays(line.days ?? '') ?? [],
          departs: line.departs,
          title: timetable.title,
          board,
          utc: timetable.timeBasis === TimeBasis.utc,
          updatedAt: timetable.updatedAt,
        });
        byCode.set(code, list);
      }
    }
    return byCode;
  }

  /** An airline's routes for the aircraft class asked, with its hubs and airports. */
  private networkResult(
    airline: Airline,
    kept: { readonly fetchedAt: string; readonly flights: readonly AirlineFlight[] },
    source: AirlineSourceInfo,
    input: Pick<AirlineNetworkInput, 'aircraftClass' | 'hubsOnly'>,
  ): AirlineNetworkResult {
    const pairs = airlinePairs(kept.flights);
    const hubs = airlineHubs(pairs);
    const pool = new Map(this.xplanePool().map((airport) => [airport.ident, airport]));
    const routes = airlineRoutes(pairs, {
      airport: (ident) => pool.get(ident),
      aircraft:
        input.aircraftClass === undefined ? undefined : AircraftClasses[input.aircraftClass],
      hubs,
      hubsOnly: input.hubsOnly,
    });
    const idents = new Set(routes.flatMap((route) => [route.from, route.to]));
    return {
      airline,
      fetchedAt: kept.fetchedAt,
      source,
      hubs,
      hubsOnly: input.hubsOnly,
      allRoutes: pairs.length,
      routes,
      airports: [...idents].flatMap((ident) => {
        const airport = pool.get(ident);
        return airport === undefined
          ? []
          : [
              {
                ident,
                name: airport.name,
                latitude: airport.latitude,
                longitude: airport.longitude,
              },
            ];
      }),
    };
  }

  /** What an airline tour would be: the chain, its parts, distance and time; nothing is saved. */
  async previewAirlineTour(input: AirlineTourInput): Promise<AirlineTourPreview> {
    const airline = await this.airlineNamed(input);
    const plan = this.planAirline({
      ...input,
      aircraftClass: input.aircraftClass,
      fleet: await this.fleetClassesOf(input),
      start: input.start,
    });
    return { airline, ...plan, provenance: this.calculated() };
  }

  /**
   * Chains the routes into one tour, every route once with positioning legs
   * where the chain breaks, and saves it as a grand tour of the airline:
   * each part a tour of the library (plan, section 22.1).
   */
  async createAirlineTour(input: AirlineTourInput): Promise<GrandTourView> {
    const library = this.grandLibrary();
    const airline = await this.airlineNamed(input);
    const fleet = await this.fleetClassesOf(input);
    const plan = this.planAirline({
      ...input,
      aircraftClass: input.aircraftClass,
      fleet,
      start: input.start,
    });
    const request: GrandTourRequest = {
      countries: [],
      regions: [],
      // By the fleet: the class of most routes stands for the tour.
      aircraftClass: input.aircraftClass ?? plan.fleet?.[0]?.aircraftClass ?? AircraftClassId.jet,
      start: plan.stops[0]?.ident ?? '',
      returnHome: false,
      stageLegs: input.partLegs,
      stageBy: GrandStageBy.legs,
      skipVisited: false,
      onlyInstalledScenery: false,
      avoidHubs: false,
      allowClosed: false,
      allowMilitary: false,
    };
    const at = this.now().toISOString();
    const name = cleanText(
      input.name ?? (airline.code === '' ? airline.name : `${airline.name} (${airline.code})`),
    ).slice(0, GrandTourLimit.maxNameLength);
    const timetable =
      input.timetableId === undefined
        ? await this.scheduleTimetable(input)
        : await this.options.timetables?.get(input.timetableId);
    if (input.timetableId !== undefined && timetable === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No timetable ${input.timetableId}.`);
    }
    const stages = await this.saveStages(
      name,
      request,
      plan.stages,
      1,
      input.plannedAt ?? at,
      timetable === undefined
        ? undefined
        : { lines: timetable.lines, basis: timetable.timeBasis, currency: timetable.currency },
    );
    // Routes to an airport not in the database cannot be flown, and out-and-backs
    // leave out routes away from the hub: neither is part of the network.
    const unknown = new Set([...plan.unknown, ...plan.skipped].map(([a, b]) => `${a}-${b}`));
    const flown = input.routes
      .map(([from, to], index) => ({
        route: [from.toUpperCase(), to.toUpperCase()] as const,
        aircraftClass: fleet?.[index],
      }))
      .filter(({ route: [from, to] }) => !unknown.has(`${from}-${to}`));
    const routes = flown.map((entry) => entry.route);
    const fleetClasses =
      fleet === undefined
        ? undefined
        : flown.map((entry) => entry.aircraftClass ?? AircraftClassId.jet);
    const grandTour: GrandTour = {
      format: GrandTourFormat.name,
      formatVersion: GrandTourFormat.version,
      id: this.newId(),
      name,
      createdAt: at,
      updatedAt: at,
      request,
      targets: [...new Set(plan.stops.map((stop) => stop.ident))],
      unreachable: [],
      stages,
      replans: 0,
      airline: {
        code: airline.code,
        name: airline.name,
        routes,
        ...(input.style === AirlineTourStyle.outAndBack
          ? { style: input.style, hub: plan.stops[0]?.ident ?? '' }
          : {}),
        ...(fleetClasses === undefined ? {} : { fleetClasses }),
        ...(input.source === undefined ? {} : { source: cleanText(input.source) }),
      },
    };
    await library.save(grandTour);
    return this.grandView(grandTour);
  }

  /**
   * The airline's name from the downloaded list; its code when the list does
   * not have it. No code: the pilot's own route list.
   */
  private async airlineNamed(
    input: Pick<AirlineTourInput, 'code' | 'historic' | 'schedules' | 'sources'>,
  ): Promise<{ code: string; name: string }> {
    if (input.code === undefined) return { code: '', name: OwnRoutesWord };
    const code = input.code.toUpperCase();
    const sources = tourSources(input);
    const data = this.options.airlineData;
    // As today's list names it, else the schedules, else 2014's.
    if (sources.current !== undefined && data !== undefined) {
      const found = (await data.airlines()).airlines.find(
        (entry) => entry.code === sources.current,
      );
      if (found !== undefined) return { code, name: found.name };
    }
    if (sources.schedules !== undefined) {
      const list = await this.options.scheduleData?.list();
      const found = list?.airlines.find((entry) => entry.code === sources.schedules);
      if (found !== undefined) return { code, name: found.name };
    }
    if (sources.historic !== undefined && data !== undefined) {
      const found = (await data.historicAirlines()).airlines.find(
        (entry) => entry.code === sources.historic,
      );
      if (found !== undefined) return { code, name: found.name };
    }
    return { code, name: code };
  }

  /** The routes chained and cut into parts; an error when none can be flown. */
  private planAirline(options: {
    readonly routes: readonly (readonly [string, string])[];
    readonly aircraftClass: AircraftClassId | undefined;
    /** Flown as the fleet: each route's aircraft, in the order of `routes`. */
    readonly fleet?: readonly AircraftClassId[] | undefined;
    readonly partLegs: number;
    readonly start: string | undefined;
    readonly style: AirlineTourStyle;
  }): AirlineTourPlan {
    if (options.aircraftClass === undefined) return this.planAirlineFleet(options);
    const { routes, partLegs, start } = options;
    const pool = this.xplanePool();
    const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
    const aircraft = AircraftClasses[options.aircraftClass];
    const airport = (ident: string) => byIdent.get(ident);
    const chain =
      options.style === AirlineTourStyle.outAndBack
        ? hubOutAndBacks(routes, { airport, hub: start ?? busiestAirport(routes) ?? '' })
        : chainAirlineRoutes(routes, { airport, aircraft, connectors: pool, start });
    if (chain.routes === 0) {
      throw new ApiError(
        ApiErrorCode.badGrandTour,
        options.style === AirlineTourStyle.outAndBack
          ? 'No route from the hub has both airports in the database.'
          : 'None of the routes has both airports in the database.',
      );
    }
    const stages = airlineTourStages(chain.stops, partLegs, (ident) => byIdent.get(ident));
    const distanceNm = stages.reduce((sum, stage) => sum + stage.distanceNm, 0);
    return {
      stops: chain.stops,
      stages,
      routes: chain.routes,
      positioning: chain.positioning,
      jumps: chain.jumps,
      unknown: chain.unknown,
      skipped: chain.skipped,
      legs: chain.stops.length - 1,
      distanceNm,
      flightMinutes: (distanceNm / aircraft.cruiseKts) * MinutesPerHour,
    };
  }

  /**
   * An airline tour flown as the airline's fleet: the routes grouped by the
   * aircraft each would be flown with (routeFleetClass, a jet for the ones
   * no class reaches), the busiest group first, each group its own chain
   * in parts of that aircraft; a group starts where the last one ended
   * when it can.
   */
  private planAirlineFleet(options: {
    readonly routes: readonly (readonly [string, string])[];
    readonly fleet?: readonly AircraftClassId[] | undefined;
    readonly partLegs: number;
    readonly start: string | undefined;
    readonly style: AirlineTourStyle;
  }): AirlineTourPlan {
    const byIdent = new Map(this.xplanePool().map((airport) => [airport.ident, airport]));
    const groups = new Map<AircraftClassId, (readonly [string, string])[]>();
    for (const [index, route] of options.routes.entries()) {
      const [from, to] = route;
      const aircraftClass =
        options.fleet?.[index] ??
        routeFleetClass(byIdent.get(from.toUpperCase()), byIdent.get(to.toUpperCase())) ??
        AircraftClassId.jet;
      groups.set(aircraftClass, [...(groups.get(aircraftClass) ?? []), route]);
    }
    const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
    const plans: { readonly aircraftClass: AircraftClassId; readonly plan: AirlineTourPlan }[] = [];
    const unknown: (readonly [string, string])[] = [];
    let start = options.start;
    for (const [aircraftClass, routes] of ordered) {
      const touches = (ident: string | undefined) =>
        ident !== undefined &&
        routes.some(([from, to]) => from.toUpperCase() === ident || to.toUpperCase() === ident);
      try {
        const plan = this.planAirline({
          ...options,
          fleet: undefined,
          routes,
          aircraftClass,
          start: touches(start) ? start : undefined,
        });
        plans.push({ aircraftClass, plan });
        start = plan.stops.at(-1)?.ident ?? start;
      } catch (error) {
        // A group whose airports are all unknown: its routes are left out.
        if (!(error instanceof ApiError)) throw error;
        unknown.push(...routes);
      }
    }
    if (plans.length === 0) {
      throw new ApiError(
        ApiErrorCode.badGrandTour,
        'None of the routes has both airports in the database.',
      );
    }
    const sum = (value: (plan: AirlineTourPlan) => number) =>
      plans.reduce((total, entry) => total + value(entry.plan), 0);
    return {
      stops: plans.flatMap((entry) => entry.plan.stops),
      stages: plans.flatMap((entry) =>
        entry.plan.stages.map((stage) => ({ ...stage, aircraftClass: entry.aircraftClass })),
      ),
      routes: sum((plan) => plan.routes),
      positioning: sum((plan) => plan.positioning),
      jumps: sum((plan) => plan.jumps),
      unknown: [...unknown, ...plans.flatMap((entry) => entry.plan.unknown)],
      skipped: plans.flatMap((entry) => entry.plan.skipped),
      legs: sum((plan) => plan.legs),
      distanceNm: sum((plan) => plan.distanceNm),
      flightMinutes: sum((plan) => plan.flightMinutes),
      fleet: plans.map((entry) => ({
        aircraftClass: entry.aircraftClass,
        routes: entry.plan.routes,
        parts: entry.plan.stages.length,
      })),
    };
  }

  /**
   * Flown as the fleet (no class picked): each route's aircraft, in the
   * order of the routes. A historic airline's routes name the types it flew
   * (OpenFlights), so a route gets the class of those; otherwise the class
   * comes from leg length and runways. Undefined: one class for all.
   */
  private async fleetClassesOf(input: AirlineTourInput): Promise<AircraftClassId[] | undefined> {
    if (input.aircraftClass !== undefined) return undefined;
    const pool = new Map(this.xplanePool().map((airport) => [airport.ident, airport]));
    const historicCode = tourSources(input).historic;
    const kept =
      historicCode === undefined ? undefined : await this.airlines().historicRoutes(historicCode);
    const equipment = new Map(
      airlinePairs(kept?.flights ?? []).map((pair) => [
        `${pair.from}-${pair.to}`,
        pair.equipment ?? [],
      ]),
    );
    return input.routes.map(([a, b]) => {
      const [from, to] = [a.toUpperCase(), b.toUpperCase()].sort() as [string, string];
      return (
        routeFleetClass(pool.get(from), pool.get(to), equipment.get(`${from}-${to}`)) ??
        AircraftClassId.jet
      );
    });
  }

  /**
   * A timetable read from a picture or a page: the lines checked against the
   * airport database (what to look at again), the routes they give, and the
   * source line for an airline tour. Saved only with `save`.
   */
  async importTimetable(
    input: ImportTimetableInput & { readonly save: boolean },
  ): Promise<TimetableImport> {
    const library = this.options.timetables;
    if (input.save && library === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Timetables are not available here.');
    }
    const at = this.now().toISOString();
    // One that comes with the app stays as it is: the pilot's changes are saved as their own copy.
    const previous =
      input.id === undefined || isBuiltInTimetable(input.id)
        ? undefined
        : await library?.get(input.id);
    const origin = input.origin;
    const lines: TimetableLine[] = [
      ...input.lines.map((line) => ({
        ...line,
        from: line.from ?? origin?.city ?? '',
        fromIdent:
          line.fromIdent !== undefined
            ? line.fromIdent
            : line.from === undefined
              ? (origin?.ident ?? null)
              : null,
      })),
      // Each leg of a multi-stop flight a line of its own.
      ...input.flights.flatMap((flight) => flightLines(flight)),
    ];
    if (lines.length === 0) {
      throw new ApiError(ApiErrorCode.badEdit, 'The timetable has no lines and no flights.');
    }
    if (lines.length > TimetableLimit.maxLines) {
      throw new ApiError(ApiErrorCode.badEdit, `At most ${TimetableLimit.maxLines} lines.`);
    }
    const unnamed = lines.findIndex((line) => line.from === '');
    if (unnamed >= 0) {
      throw new ApiError(
        ApiErrorCode.badEdit,
        `Line ${unnamed + 1} names no departure city, and the timetable gives no origin.`,
      );
    }
    const timetable: Timetable = {
      format: TimetableFormat.name,
      formatVersion: TimetableFormat.version,
      id: previous?.id ?? this.newId(),
      title: cleanText(input.title),
      issuer: input.issuer,
      validFrom: input.validFrom,
      validTo: input.validTo,
      timeBasis: input.timeBasis,
      currency: input.currency,
      layout: input.layout,
      pictureName: input.pictureName,
      lines,
      createdAt: previous?.createdAt ?? at,
      updatedAt: at,
    };
    const findings = checkTimetable(lines, (ident) => this.options.airports.airport(ident));
    if (input.save && library !== undefined) await library.save(timetable);
    const dates = [timetable.validFrom, timetable.validTo].filter((date) => date !== null);
    return {
      timetable,
      saved: input.save,
      findings,
      routes: timetableRoutes(lines),
      source: dates.length === 0 ? timetable.title : `${timetable.title} (${dates.join(' – ')})`,
    };
  }

  /** One saved timetable. */
  async getTimetable(input: { readonly id: string }): Promise<Timetable> {
    const timetable = await this.options.timetables?.get(input.id);
    if (timetable === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No timetable ${input.id}.`);
    }
    return timetable;
  }

  /** A saved timetable's routes and source line, for an airline tour. */
  async timetableTour(id: string): Promise<{
    readonly routes: readonly [string, string][];
    readonly source: string;
  }> {
    const timetable = await this.options.timetables?.get(id);
    if (timetable === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No timetable ${id}.`);
    }
    const dates = [timetable.validFrom, timetable.validTo].filter((date) => date !== null);
    return {
      routes: timetableRoutes(timetable.lines),
      source: dates.length === 0 ? timetable.title : `${timetable.title} (${dates.join(' – ')})`,
    };
  }

  /** The pilot's timetables, newest first, then those that come with the app. */
  async listTimetables(): Promise<{ readonly timetables: readonly TimetableSummary[] }> {
    const all = (await this.options.timetables?.list()) ?? [];
    const own = all.filter((timetable) => !isBuiltInTimetable(timetable.id));
    const builtIn = all.filter((timetable) => isBuiltInTimetable(timetable.id));
    return {
      timetables: [...own.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), ...builtIn].map(
        (timetable) => ({
          id: timetable.id,
          title: timetable.title,
          validFrom: timetable.validFrom,
          validTo: timetable.validTo,
          lines: timetable.lines.length,
          routes: timetableRoutes(timetable.lines).length,
          updatedAt: timetable.updatedAt,
          builtIn: isBuiltInTimetable(timetable.id),
          origin: timetableOrigin(timetable.lines),
        }),
      ),
    };
  }

  private profileLibrary(): AircraftProfileLibrary {
    if (this.options.aircraftProfiles === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Aircraft profiles are not available here.');
    }
    return this.options.aircraftProfiles;
  }

  /** The pilot's aircraft profiles, each with what a ferry plan still lacks. */
  async listAircraftProfiles(): Promise<{
    readonly profiles: readonly (AircraftProfile & { readonly missing: RequiredPerformance[] })[];
    /** Files of the pilot's profile folder that are not Little Navmap performance files. */
    readonly unreadable: number;
  }> {
    const library = this.profileLibrary();
    const profiles = await library.list();
    const { unreadable } = await library.fromFolder();
    return {
      profiles: profiles.map((profile) => ({ ...profile, missing: missingPerformance(profile) })),
      unreadable,
    };
  }

  async saveAircraftProfile(input: SaveAircraftProfileInput): Promise<AircraftProfile> {
    const library = this.profileLibrary();
    const existing = input.id === undefined ? undefined : await library.get(input.id);
    if (input.id !== undefined && existing === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No aircraft profile ${input.id}.`);
    }
    // A profile of the pilot's folder follows its file: a change is a copy kept here.
    const keep = existing === undefined || existing.fromFolder === true ? undefined : input.id;
    const profile: AircraftProfile = {
      ...input.profile,
      id: keep ?? this.newId(),
      updatedAt: this.now().toISOString(),
    };
    await library.save(profile);
    return profile;
  }

  /** Reads a Little Navmap performance file into a new profile. */
  async importLnmPerf(input: ImportLnmPerfInput): Promise<AircraftProfile> {
    let performance: AircraftPerformance;
    try {
      performance = parseLnmPerf(input.text, input.fileName);
    } catch (error) {
      if (error instanceof LnmPerfError)
        throw new ApiError(ApiErrorCode.badPerformance, error.message);
      throw error;
    }
    return this.saveAircraftProfile({ profile: performance });
  }

  /**
   * A ferry flight: legs within the profile's range plus reserve, fewest
   * stops first, with alternates, overnight stops and the briefing (Phase 9).
   */
  async planFerry(input: PlanFerryInput): Promise<PlanFerryResult> {
    return (await this.ferry(input)).result;
  }

  /**
   * Plans a ferry flight and saves it as a one-way ferry tour: its stops
   * say why they are there, its legs keep the ferry's alternates, and its
   * briefing is the Ferry Flight Briefing in each language there is.
   */
  async saveFerry(input: SaveFerryInput): Promise<TourResult> {
    const library = this.library();
    const { result, profile, aircraft } = await this.ferry(input);
    const route = [result.departure.ident, ...result.legs.map((leg) => leg.to)];
    const plannedAt = (input.at === undefined ? this.now() : new Date(input.at)).toISOString();
    const skeleton = this.skeletonTour({
      name: cleanText(
        input.name ?? `${result.departure.ident} – ${result.destination.ident} (${profile.name})`,
      ).slice(0, ApiLimit.maxTourNameLength),
      aircraft,
      rules: { ...defaultRules(aircraft.visualRules), customs: true },
      plannedAt,
      source: TourSource.generator,
      tags: ['ferry'],
      ...(input.description === undefined ? {} : { description: cleanText(input.description) }),
      settings: {
        avoidHubs: false,
        legMinNm: Math.min(
          aircraft.legNm.min,
          ...result.legs.map((leg) => Math.floor(leg.distanceNm)),
        ),
        legMaxNm: Math.ceil(result.rangeNm),
      },
    });
    const routed = this.reroute(skeleton, route, { added: route, plannedAt });
    const purposes = new Map(result.stops.map((stop) => [stop.ident, stop.purposes.join('+')]));
    const text = this.options.ferryText;
    const unit = result.profile.fuelUnit;
    const tour: Tour = {
      ...routed,
      type: TourType.ferry,
      stops: routed.stops.map((stop) => ({
        ...stop,
        classification: purposes.get(stop.ident) ?? stop.classification,
      })),
      legs: routed.legs.map((leg, index) => ({
        ...leg,
        alternates: result.legs[index]?.alternates ?? leg.alternates,
      })),
      totals: { ...routed.totals, days: result.days },
      // The generator looked for alternates in its own smaller radius; the ferry's are on the legs.
      warnings: routed.warnings.filter(
        (warning) =>
          warning.code !== WarningCode.noAlternate ||
          (warning.leg !== undefined && (result.legs[warning.leg]?.alternates.length ?? 0) === 0),
      ),
      ...(text === undefined
        ? {}
        : {
            briefings: Object.fromEntries(
              text.locales().map((locale) => {
                const say = (key: string, values?: Readonly<Record<string, string | number>>) =>
                  fillText(text.text(locale, key), values);
                return [
                  locale,
                  {
                    title: '',
                    text: `# ${say(FerryBriefingKey.title)}

${ferryBriefingMarkdown(result, result.briefing, say, unit)}`,
                  },
                ];
              }),
            ),
          }),
    };
    await library.create(tour);
    return { tour: (await library.get(tour.id)) ?? tour };
  }

  private async ferry(input: PlanFerryInput): Promise<{
    readonly result: PlanFerryResult;
    readonly profile: AircraftProfile;
    readonly aircraft: AircraftClass;
  }> {
    const profile = await this.profileLibrary().get(input.profileId);
    if (profile === undefined) {
      throw new ApiError(ApiErrorCode.notFound, `No aircraft profile ${input.profileId}.`);
    }
    const pool = this.options.airports.generatorPool();
    const find = (ident: string): GeneratorAirport => {
      const upper = ident.toUpperCase();
      const airport = pool.find((each) => each.ident === upper);
      if (airport === undefined) {
        throw new ApiError(ApiErrorCode.notFound, `No land airport ${ident} in the database.`);
      }
      return airport;
    };
    const departure = find(input.departure);
    const destination = find(input.destination);
    const aircraft = AircraftClasses[input.aircraftClass];
    let plan: FerryPlan;
    try {
      plan = planFerry(departure, destination, pool, profile, aircraft, {
        ...(input.reserveMinutes === undefined ? {} : { reserveMinutes: input.reserveMinutes }),
        ...(input.reservePercent === undefined ? {} : { reservePercent: input.reservePercent }),
        ...(input.crewDayHours === undefined ? {} : { crewDayHours: input.crewDayHours }),
        at: input.at === undefined ? this.now() : new Date(input.at),
      });
    } catch (error) {
      if (!(error instanceof FerryError)) throw error;
      throw new ApiError(
        error.reason === 'missing-performance' || error.reason === 'no-range'
          ? ApiErrorCode.badPerformance
          : ApiErrorCode.notUsable,
        error.message,
      );
    }
    const end = (airport: GeneratorAirport): FerryEnd => ({
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      isoCountry: airport.isoCountry,
    });
    return {
      profile,
      aircraft,
      result: {
        ...plan,
        departure: end(departure),
        destination: end(destination),
        profile: {
          id: profile.id,
          name: profile.name,
          fuelUnit: profile.fuelUnit,
          missing: missingPerformance(profile),
        },
        briefing: ferryBriefing(plan, profile),
        provenance: this.calculated(),
      },
    };
  }

  async removeAircraftProfile(input: AircraftProfileIdInput): Promise<RemoveTourResult> {
    if (!(await this.profileLibrary().remove(input.id))) {
      throw new ApiError(ApiErrorCode.notFound, `No aircraft profile ${input.id}.`);
    }
    return { id: input.id, movedToTrash: false };
  }

  private eventLibrary(): EventLibrary {
    if (this.options.ownEvents === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Own events are not available here.');
    }
    return this.options.ownEvents;
  }

  /** The grand tours, each with its stages' route, figures and picture. */
  async listGrandTours(): Promise<{ readonly grandTours: readonly GrandTourListEntry[] }> {
    const summaries = await this.grandLibrary().list();
    const tours = new Map((await this.library().list()).tours.map((tour) => [tour.id, tour]));
    const grandTours: GrandTourListEntry[] = [];
    for (const summary of summaries) {
      const grandTour = await this.grandLibrary().get(summary.id);
      const stages = (grandTour?.stages ?? []).flatMap((stage) => {
        const tour = tours.get(stage.tourId);
        return tour === undefined ? [] : [tour];
      });
      const route = stages.flatMap((tour, index) =>
        index === 0
          ? tour.route
          : tour.route.slice(tour.route[0] === stages[index - 1]?.route.at(-1) ? 1 : 0),
      );
      const pictured = stages.find((tour) => tour.cover !== undefined || tour.picture != null);
      grandTours.push({
        ...summary,
        ...(pictured === undefined
          ? {}
          : {
              pictureTour: {
                id: pictured.id,
                ...(pictured.cover === undefined ? {} : { cover: pictured.cover }),
                ...(pictured.picture == null ? {} : { picture: pictured.picture }),
              },
            }),
        route,
        legs: stages.reduce((sum, tour) => sum + tour.legs, 0),
        legsFlown: stages.reduce((sum, tour) => sum + (tour.legsFlown ?? 0), 0),
        totalNm: stages.reduce((sum, tour) => sum + tour.totalNm, 0),
        aircraftClass: grandTour?.request.aircraftClass,
        stopCountries: [...new Set(stages.flatMap((tour) => tour.countries))],
        stagesDone: stages.filter((tour) => tour.status === TourStatus.completed).length,
      });
    }
    return { grandTours };
  }

  /** The grand tour with its progress: targets by status, regions, stages. */
  async getGrandTour(input: GrandTourIdInput): Promise<GrandTourView> {
    return this.grandView(await this.grandTour(input.id));
  }

  /**
   * Plans the airports not visited yet again: stages not started are
   * replaced (their tours go to the trash), stages flown or being flown
   * stay. The new stages start at `from`, or where the last kept stage
   * ends, or at the home base.
   */
  async replanGrandTour(input: ReplanGrandTourInput): Promise<GrandTourView> {
    const grandTour = await this.grandTour(input.id);
    if (grandTour.authored !== undefined) {
      throw new ApiError(
        ApiErrorCode.badGrandTour,
        'This grand tour flies a route its author laid out; it is not planned again.',
      );
    }
    if (grandTour.series !== undefined) {
      throw new ApiError(
        ApiErrorCode.badGrandTour,
        'This grand tour is a series; add tours from its template instead.',
      );
    }
    const tours = await this.stageTours(grandTour);
    const kept = grandTour.stages.filter((stage) => {
      const tour = tours.get(stage.tourId);
      return tour !== undefined && tour.progress.status !== TourStatus.planned;
    });
    const dropped = grandTour.stages.filter(
      (stage) => tours.get(stage.tourId)?.progress.status === TourStatus.planned,
    );
    const visited = await this.visitedAirports([...tours.values()]);
    // Airports of stages being flown are theirs, not the new stages'.
    for (const stage of kept) {
      if (tours.get(stage.tourId)?.progress.status !== TourStatus.completed) {
        for (const ident of stage.idents) visited.add(ident);
      }
    }
    const from = input.from?.toUpperCase() ?? kept.at(-1)?.idents.at(-1) ?? grandTour.request.start;
    if (grandTour.airline !== undefined) {
      return this.replanAirline(grandTour, grandTour.airline, kept, dropped, from);
    }
    const plan = this.planGrand(
      { ...grandTour.request, start: from, skipVisited: true },
      visited,
      grandTour.request.returnHome ? grandTour.request.start : undefined,
    );
    for (const stage of dropped) await this.library().remove(stage.tourId, this.now());
    const at = this.now().toISOString();
    const stages = await this.saveStages(
      grandTour.name,
      grandTour.request,
      plan.stages,
      kept.length + 1,
      at,
    );
    const area = grandTourTargets(this.options.airports.generatorPool(), grandTour.request).map(
      (airport) => airport.ident,
    );
    const updated: GrandTour = {
      ...grandTour,
      updatedAt: at,
      targets: area,
      unreachable: plan.unreachable,
      stages: [...kept.map((stage, index) => ({ ...stage, number: index + 1 })), ...stages],
      replans: grandTour.replans + 1,
    };
    await this.grandLibrary().save(updated);
    return this.grandView(updated);
  }

  /**
   * An airline tour planned again: the routes the kept parts fly are done
   * or under way; the others are chained again from `from`.
   */
  private async replanAirline(
    grandTour: GrandTour,
    airline: GrandTourAirline,
    kept: readonly GrandStage[],
    dropped: readonly GrandStage[],
    from: string,
  ): Promise<GrandTourView> {
    const key = (a: string, b: string): string => (a < b ? `${a}-${b}` : `${b}-${a}`);
    const covered = new Set(
      kept.flatMap((stage) =>
        stage.idents.slice(1).map((ident, index) => key(stage.idents[index] ?? '', ident)),
      ),
    );
    const left = airline.routes.flatMap((route, index) =>
      covered.has(key(route[0], route[1]))
        ? []
        : [{ route, aircraftClass: airline.fleetClasses?.[index] }],
    );
    const remaining = left.map((entry) => entry.route);
    // Flown as the fleet: each route keeps its aircraft.
    const fleet =
      airline.fleetClasses === undefined
        ? undefined
        : left.map((entry) => entry.aircraftClass ?? AircraftClassId.jet);
    const stages =
      remaining.length === 0
        ? []
        : this.planAirline({
            routes: remaining,
            aircraftClass: fleet === undefined ? grandTour.request.aircraftClass : undefined,
            fleet,
            partLegs: grandTour.request.stageLegs,
            // Out-and-backs always leave from the hub.
            start: airline.hub ?? from,
            style: airline.style ?? AirlineTourStyle.chain,
          }).stages;
    for (const stage of dropped) await this.library().remove(stage.tourId, this.now());
    const at = this.now().toISOString();
    const saved = await this.saveStages(
      grandTour.name,
      grandTour.request,
      stages,
      kept.length + 1,
      at,
    );
    const updated: GrandTour = {
      ...grandTour,
      updatedAt: at,
      stages: [...kept.map((stage, index) => ({ ...stage, number: index + 1 })), ...saved],
      replans: grandTour.replans + 1,
    };
    await this.grandLibrary().save(updated);
    return this.grandView(updated);
  }

  /** Moves the grand tour to the trash; its stage tours stay in the library. */
  async removeGrandTour(input: GrandTourIdInput): Promise<RemoveTourResult> {
    const series = (await this.grandLibrary().get(input.id))?.series;
    const moved = await this.grandLibrary().remove(input.id, this.now());
    if (!moved) throw this.noSuchGrandTour(input.id);
    // A series' grand tour and its series go together; its tours stay.
    if (series !== undefined) await this.seriesLibrary().remove(series.id, this.now());
    return { id: input.id, movedToTrash: true };
  }

  private planGrand(
    request: GrandTourRequest,
    visited: ReadonlySet<string>,
    home?: string,
    at: Date = this.now(),
  ): GrandTourPlan {
    try {
      return planGrandTour(this.options.airports.generatorPool(), request, visited, home, at);
    } catch (error) {
      if (error instanceof GrandTourError) {
        throw new ApiError(
          error.code === 'unknown-start' ? ApiErrorCode.notFound : ApiErrorCode.badGrandTour,
          error.message,
        );
      }
      throw error;
    }
  }

  /** Each planned stage as a free-route tour, tagged with the grand tour's name. */
  private async saveStages(
    name: string,
    request: GrandTourRequest,
    plans: readonly GrandStagePlan[],
    firstNumber: number,
    plannedAt: string,
    timetable?: FlownTimetable,
  ): Promise<GrandStage[]> {
    // A timetable's parts follow on: each leaves when the last one has landed.
    let ready = new Date(plannedAt);
    const last = firstNumber + plans.length - 1;
    const tag = name.slice(0, TourLimit.maxTagLength);
    const stages: GrandStage[] = [];
    for (const [index, plan] of plans.entries()) {
      // A part flown with its own aircraft (an airline's fleet) keeps it.
      const aircraft = AircraftClasses[plan.aircraftClass ?? request.aircraftClass];
      const number = firstNumber + index;
      const idents = plan.stops.map((stop) => stop.ident);
      const skeleton = this.skeletonTour({
        // Zero-padded, so the tour list sorts the parts in order: 01/24 … 24/24.
        name: `${name} ${String(number).padStart(String(last).length, '0')}/${last}`.slice(
          0,
          TourLimit.maxNameLength,
        ),
        aircraft,
        rules: {
          ...defaultRules(aircraft.visualRules),
          ...(request.clearCustoms === true ? { customs: true } : {}),
        },
        plannedAt,
        source: TourSource.generator,
        tags: [tag],
        settings: {
          avoidHubs: request.avoidHubs,
          allowClosed: request.allowClosed,
          allowMilitary: request.allowMilitary,
          countries: [...request.countries],
        },
      });
      const routed = this.reroute(skeleton, idents, { added: idents });
      // An airline tour marks the legs that only reach the next route.
      const marked = plan.stops.some((stop) => stop.positioning === true)
        ? {
            ...routed,
            legs: routed.legs.map((leg, legIndex) =>
              plan.stops[legIndex + 1]?.positioning === true ? { ...leg, positioning: true } : leg,
            ),
          }
        : routed;
      const tour = timetable === undefined ? marked : this.flyTimetable(marked, timetable, ready);
      ready = new Date(tour.legs.at(-1)?.arriveAt ?? tour.plannedAt);
      // Jets and turboprops get their IFR routes, when the navdata is there.
      await this.library().create(await this.ifrIfInstrument(tour));
      stages.push({ number, tourId: tour.id, idents });
    }
    return stages;
  }

  /**
   * The legs a timetable line flies leave on the days and at the times
   * printed; the others follow on after a turnaround (timetable-schedule.ts).
   */
  private flyTimetable(tour: Tour, timetable: FlownTimetable, ready: Date): Tour {
    const byIdent = new Map(
      this.options.airports.generatorPool().map((airport) => [airport.ident, airport]),
    );
    const times = timetableSchedule(
      tour.legs.map((leg) => ({ from: leg.from, to: leg.to, minutes: leg.minutes })),
      timetable.lines,
      timetable.basis,
      ready,
      (ident) => byIdent.get(ident)?.longitude,
    );
    const legs = tour.legs.map((leg, index) => {
      const time = times[index];
      if (time === undefined) return leg;
      const line = time.line === undefined ? undefined : timetable.lines[time.line];
      return {
        ...leg,
        departAt: time.departAt.toISOString(),
        arriveAt: time.arriveAt.toISOString(),
        minutes: time.minutes,
        ...(line === undefined
          ? {}
          : {
              timetable: {
                flightNumber: line.flightNumber,
                days: line.days,
                departs: line.departs,
                arrives: line.arrives,
                fare: line.fare,
                aircraft: line.aircraft,
                currency: line.fare === null ? null : timetable.currency,
              },
            }),
      };
    });
    const days = new Set(legs.map((leg) => leg.departAt.slice(0, IsoDateLength))).size;
    return {
      ...tour,
      plannedAt: legs[0]?.departAt ?? tour.plannedAt,
      legs,
      totals: {
        ...tour.totals,
        flightMinutes: legs.reduce((sum, leg) => sum + leg.minutes, 0),
        days: Math.max(days, 1),
      },
    };
  }

  private async grandView(grandTour: GrandTour): Promise<GrandTourView> {
    const tours = await this.stageTours(grandTour);
    const visited = await this.visitedAirports([]);
    const progress = grandTourProgress(
      grandTour,
      this.options.airports.generatorPool(),
      visited,
      tours,
    );
    return {
      ...progress,
      regions: this.namedRegions(progress.regions),
      ...(grandTour.airline === undefined
        ? {}
        : {
            airline: airlineRouteProgress(grandTour.airline.routes, [
              ...(await this.flownRoutes()),
              ...stageRoutes([...tours.values()]),
            ]),
          }),
    };
  }

  /** Regions with their names, where the region names are known. */
  private namedRegions<Region extends { readonly code: string }>(
    regions: readonly Region[],
  ): Region[] {
    const nameOf = this.options.regionName;
    if (nameOf === undefined) return [...regions];
    return regions.map((region) => {
      const name = nameOf(region.code);
      return name === undefined ? region : { ...region, name };
    });
  }

  private async stageTours(grandTour: GrandTour): Promise<Map<string, Tour>> {
    const tours = new Map<string, Tour>();
    for (const stage of grandTour.stages) {
      const tour = await this.library().get(stage.tourId);
      if (tour !== undefined) tours.set(stage.tourId, tour);
    }
    return tours;
  }

  /** The logbook's and the recorder's airports, and the given stages' completed legs. */
  private async visitedAirports(stageTours: readonly Tour[]): Promise<Set<string>> {
    const visited = new Set(this.options.visited === undefined ? [] : await this.options.visited());
    for (const tour of stageTours) for (const ident of stageVisits(tour)) visited.add(ident);
    return visited;
  }

  /** Airport pairs flown, from the logbook and the recorder. */
  private async flownRoutes(): Promise<readonly (readonly [string, string])[]> {
    if (this.options.flown !== undefined) return this.options.flown();
    return (await this.options.pilotHistory?.())?.flown ?? [];
  }

  private async grandTour(id: string): Promise<GrandTour> {
    const grandTour = await this.grandLibrary().get(id);
    if (grandTour === undefined) throw this.noSuchGrandTour(id);
    return grandTour;
  }

  private grandLibrary(): GrandTourLibrary {
    const library = this.options.grandTours;
    if (library === undefined || this.options.tours === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Grand tours are not available here.');
    }
    return library;
  }

  private noSuchGrandTour(id: string): ApiError {
    return new ApiError(ApiErrorCode.noSuchGrandTour, `No grand tour ${id}.`);
  }

  // --- tour series (plan, section 13) -----------------------------------------

  /** The first `count` tours of a template, for review; nothing is saved. */
  async previewSeries(input: PreviewSeriesInput): Promise<SeriesPreview> {
    const { count, ...rest } = input;
    const template = this.seriesTemplate(rest);
    return {
      template,
      entries: this.planSeriesTours(template, await this.seriesVisited(template), count),
      provenance: this.calculated(),
    };
  }

  /** Saves the chosen tours of a preview and the series with its template. */
  async createSeries(
    input: Omit<CreateSeriesInput, 'template'> & {
      readonly template: SeriesTemplateInput | SeriesTemplate;
    },
  ): Promise<SeriesView> {
    const library = this.seriesLibrary();
    const template = this.seriesTemplate(input.template);
    const entries = this.planSeriesTours(template, await this.seriesVisited(template), input.count);
    const at = this.now().toISOString();
    const saved = await this.saveSeriesTours(template, entries, input.indexes);
    const series: Series = {
      format: SeriesFormat.name,
      formatVersion: SeriesFormat.version,
      id: this.newId(),
      name: template.name,
      createdAt: at,
      updatedAt: at,
      template,
      tours: saved,
      planned: input.count,
    };
    await library.save(series);
    await this.syncSeriesGrandTour(series);
    return this.seriesView(series);
  }

  async listSeries(): Promise<{ readonly series: readonly SeriesSummary[] }> {
    return { series: await this.seriesLibrary().list() };
  }

  async getSeries(input: SeriesIdInput): Promise<SeriesView> {
    return this.seriesView(await this.series(input.id));
  }

  /** The next `count` tours of a series, for review; nothing is saved. */
  async moreSeries(input: MoreSeriesInput): Promise<SeriesPreview> {
    const series = await this.series(input.id);
    const to = Math.min(series.planned + input.count, SeriesLimit.maxIndex);
    if (to <= series.planned) {
      throw new ApiError(
        ApiErrorCode.badSeries,
        `A series holds at most ${SeriesLimit.maxIndex} tours.`,
      );
    }
    return {
      template: series.template,
      entries: this.planSeriesTours(
        series.template,
        await this.seriesVisited(series.template),
        to,
        series.planned,
      ),
      provenance: this.calculated(),
    };
  }

  /** Saves the chosen tours of `moreSeries` (same count) into the series. */
  async addToSeries(input: AddToSeriesInput): Promise<SeriesView> {
    const series = await this.series(input.id);
    const to = Math.min(series.planned + input.count, SeriesLimit.maxIndex);
    const entries = this.planSeriesTours(
      series.template,
      await this.seriesVisited(series.template),
      to,
      series.planned,
    );
    const saved = await this.saveSeriesTours(series.template, entries, input.indexes);
    const updated: Series = {
      ...series,
      updatedAt: this.now().toISOString(),
      tours: [...series.tours, ...saved],
      planned: to,
    };
    await this.seriesLibrary().save(updated);
    await this.syncSeriesGrandTour(updated);
    return this.seriesView(updated);
  }

  /**
   * Gives every tour of the series the rules of one of them, and keeps
   * them in the template for the tours made later.
   */
  async applySeriesRules(input: ApplySeriesRulesInput): Promise<SeriesView> {
    const series = await this.series(input.id);
    if (!series.tours.some((ref) => ref.tourId === input.tourId)) {
      throw new ApiError(ApiErrorCode.badSeries, `Tour ${input.tourId} is not in the series.`);
    }
    const source = await this.tour(input.tourId);
    const { rules } = source;
    let legRules: LegRules | null | undefined;
    if (input.leg !== undefined) {
      const leg = source.legs[input.leg];
      if (leg === undefined) {
        throw new ApiError(ApiErrorCode.badSeries, `The tour has no leg ${input.leg + 1}.`);
      }
      legRules = sharedLegRules(leg.rules);
    }
    const at = this.now().toISOString();
    for (const ref of series.tours) {
      if (ref.tourId === input.tourId && legRules === undefined) continue;
      await this.library().modify(ref.tourId, (tour) => {
        const ruled = legRules === undefined ? tour : withSharedLegRules(tour, legRules);
        return { ...ruled, rules, updatedAt: at };
      });
    }
    const template: SeriesTemplate = { ...series.template, rules };
    if (legRules === null) delete (template as { legRules?: LegRules }).legRules;
    const updated: Series = {
      ...series,
      template: legRules === undefined || legRules === null ? template : { ...template, legRules },
      updatedAt: at,
    };
    await this.seriesLibrary().save(updated);
    return this.seriesView(updated);
  }

  /**
   * Every tour of the series as a catalog would hold it, in one zip:
   * `tours/<name>.xtour` for each, and `SERIES.md`, the pull request
   * description with each tour's problems.
   */
  async exportSeriesPackage(input: SeriesIdInput): Promise<{ name: string; bytes: Uint8Array }> {
    const series = await this.series(input.id);
    const files: Record<string, Uint8Array> = {};
    const checked: { tour: Tour; findings: readonly CheckFinding[] }[] = [];
    const until = Date.now() + GroundLookupMs;
    for (const ref of series.tours) {
      const tour = await this.library().get(ref.tourId);
      if (tour === undefined) continue;
      files[catalogPackagePath(tour)] = (await this.exportPackage({ id: tour.id }, until)).bytes;
      checked.push({ tour, findings: (await this.checkTour({ id: tour.id })).findings });
    }
    if (checked.length === 0) {
      throw new ApiError(ApiErrorCode.badSeries, 'The series has no tours left to export.');
    }
    files[SeriesPackageFile.description] = strToU8(seriesSubmissionText(series.name, checked));
    return {
      name: `${fileSlug(series.name) || SeriesPackageFile.fallbackName}${SeriesPackageFile.extension}`,
      // The packages are zips already: stored, not compressed again.
      bytes: zipSync(files, { level: 0, mtime: new Date(series.updatedAt) }),
    };
  }

  /** Moves the series to the trash; its tours stay in the library. */
  async removeSeries(input: SeriesIdInput): Promise<RemoveTourResult> {
    const moved = await this.seriesLibrary().remove(input.id, this.now());
    if (!moved) throw this.noSuchSeries(input.id);
    const grandTour = await this.seriesGrandTour(input.id);
    if (grandTour !== undefined) await this.grandLibrary().remove(grandTour.id, this.now());
    return { id: input.id, movedToTrash: true };
  }

  private seriesTemplate(input: SeriesTemplateInput | SeriesTemplate): SeriesTemplate {
    const { seed, plannedAt, ...rest } = input;
    // Leave absent options out rather than set to undefined (exactOptionalPropertyTypes).
    const given = Object.fromEntries(
      Object.entries(rest).filter(([, value]) => value !== undefined),
    ) as unknown as Omit<SeriesTemplate, 'seed' | 'plannedAt'>;
    return {
      ...given,
      name: cleanText(given.name),
      folderScenery: given.folderScenery ?? FolderScenery.prefer,
      ...(given.base === undefined ? {} : { base: given.base.toUpperCase() }),
      departures: given.departures.map((ident) => ident.toUpperCase()),
      seed:
        seed === undefined
          ? (this.options.drawSeed ?? (() => Math.floor(Math.random() * ApiLimit.seedRange)))()
          : typeof seed === 'string'
            ? seedFromText(seed)
            : seed,
      plannedAt: new Date(plannedAt ?? this.now()).toISOString(),
    };
  }

  private async seriesVisited(template: SeriesTemplate): Promise<readonly string[]> {
    return template.skipVisited ? [...(await this.visitedAirports([]))] : [];
  }

  private planSeriesTours(
    template: SeriesTemplate,
    visited: readonly string[],
    to: number,
    from = 0,
  ): SeriesEntry[] {
    try {
      return planSeries(
        template,
        this.routePool(template.aircraftClass, [template.base, ...template.departures]),
        visited,
        to,
        from,
      );
    } catch (error) {
      if (error instanceof SeriesError) {
        throw new ApiError(
          error.code === SeriesErrorCode.unknownAirport
            ? ApiErrorCode.notFound
            : ApiErrorCode.badSeries,
          error.message,
        );
      }
      throw error;
    }
  }

  /** The chosen entries as tours of the library, named and tagged after the series. */
  private async saveSeriesTours(
    template: SeriesTemplate,
    entries: readonly SeriesEntry[],
    indexes: readonly number[],
  ): Promise<SeriesTourRef[]> {
    const byIndex = new Map(entries.map((entry) => [entry.index, entry]));
    const chosen = [...new Set(indexes)].sort((a, b) => a - b);
    for (const index of chosen) {
      if (byIndex.get(index)?.candidate === null || !byIndex.has(index)) {
        throw new ApiError(
          ApiErrorCode.badSeries,
          `Tour ${index + 1} was not previewed or has no route.`,
        );
      }
    }
    const tag = template.name.slice(0, TourLimit.maxTagLength);
    const saved: SeriesTourRef[] = [];
    for (const index of chosen) {
      const entry = byIndex.get(index);
      if (entry === undefined || entry.candidate === null || entry.request === null) continue;
      const tour = tourFromCandidate(entry.candidate, entry.request, 1, {
        id: this.newId(),
        // Zero-padded, so the tour list sorts the tours in order.
        name: `${template.name} ${String(index + 1).padStart(SeriesNumberDigits, '0')}`.slice(
          0,
          TourLimit.maxNameLength,
        ),
        now: this.now(),
        provenance: this.tourProvenance(),
        tags: [tag],
      });
      // Made in bulk: labelled until the author has looked it over.
      await this.library().create(
        await this.ifrIfInstrument({
          ...tour,
          ...(template.rules === undefined ? {} : { rules: template.rules }),
          ...(template.legRules === undefined
            ? {}
            : { legs: withSharedLegRules(tour, template.legRules).legs }),
          reviewed: false,
        }),
      );
      saved.push({ index, tourId: tour.id });
    }
    return saved;
  }

  private async seriesView(series: Series): Promise<SeriesView> {
    const tours: SeriesTourView[] = [];
    for (const ref of series.tours) {
      const tour = await this.library().get(ref.tourId);
      tours.push({
        index: ref.index,
        tourId: ref.tourId,
        name: tour?.name ?? null,
        route: tour?.stops.map((stop) => stop.ident) ?? [],
        totalNm: tour?.totals.totalNm ?? null,
        legs: tour?.legs.length ?? 0,
        completedLegs: tour?.progress.completedLegs.length ?? 0,
        status: tour?.progress.status ?? null,
        reviewed: tour?.reviewed !== false,
      });
    }
    return { series, tours };
  }

  private async series(id: string): Promise<Series> {
    const series = await this.seriesLibrary().get(id);
    if (series === undefined) throw this.noSuchSeries(id);
    return series;
  }

  private seriesLibrary(): SeriesLibrary {
    const library = this.options.series;
    if (library === undefined || this.options.tours === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Tour series are not available here.');
    }
    return library;
  }

  private noSuchSeries(id: string): ApiError {
    return new ApiError(ApiErrorCode.noSuchSeries, `No series ${id}.`);
  }

  /**
   * Looks for a picture of the tour once: found, it is kept with the tour;
   * none found, that is kept too (null), so it is not looked for again.
   * `again` looks once more, for a tour that has a picture or none.
   */
  async findTourPicture(input: FindTourPictureInput): Promise<TourResult> {
    const tour = await this.tour(input.id);
    const find = this.options.findPicture;
    if (find === undefined || (tour.picture !== undefined && input.again !== true)) {
      return { tour };
    }
    const places: PicturePlace[] = tour.stops.map((stop) => ({
      ident: stop.ident,
      name: stop.name,
      latitude: stop.latitude,
      longitude: stop.longitude,
      wikipediaLink: this.options.airports.airport(stop.ident)?.wikipediaLink ?? null,
    }));
    // Looking again means another photo than the one shown.
    const avoid = input.again === true && tour.picture ? [tour.picture.title] : [];
    let found: TourPicture | null;
    try {
      found = await find(places, avoid);
    } catch {
      // Wikimedia busy (429) or offline: not "no photo", so nothing is
      // saved and the next look asks again.
      return { tour };
    }
    // Only the picture is written, on the tour as it is now: the look
    // took seconds, and the tour may have been edited meanwhile.
    const updated = await this.change(tour.id, (current) => ({
      ...current,
      picture: found ?? current.picture ?? null,
    }));
    return { tour: updated };
  }

  /** Sets the author's cover image (JPEG, PNG or WebP, told from its bytes). */
  async setCover(input: TourIdInput & { readonly bytes: Uint8Array }): Promise<TourResult> {
    const tour = await this.tour(input.id);
    if (input.bytes.byteLength > CoverFormat.maxBytes) {
      throw new ApiError(ApiErrorCode.badCover, 'The image is larger than 5 MB.');
    }
    const mediaType = coverMediaType(input.bytes);
    if (mediaType === undefined) {
      throw new ApiError(ApiErrorCode.badCover, 'The image is not a JPEG, PNG or WebP file.');
    }
    await this.library().writeCover(tour.id, mediaType, input.bytes);
    const updated = await this.change(tour.id, (current) => ({
      ...current,
      cover: { mediaType, version: coverVersion(input.bytes), credit: current.cover?.credit ?? '' },
      updatedAt: this.now().toISOString(),
    }));
    return { tour: updated };
  }

  /** Removes the author's cover image; the photo is shown again. */
  async removeCover(input: TourIdInput): Promise<TourResult> {
    const tour = await this.tour(input.id);
    await this.library().removeCover(tour.id);
    const updated = await this.change(tour.id, (current) => ({
      ...current,
      cover: null,
      updatedAt: this.now().toISOString(),
    }));
    return { tour: updated };
  }

  /** The cover image's bytes and type. */
  async readCover(input: TourIdInput): Promise<{ mediaType: CoverMediaType; bytes: Uint8Array }> {
    const tour = await this.tour(input.id);
    const bytes = tour.cover
      ? await this.library().readCover(tour.id, tour.cover.mediaType)
      : undefined;
    if (!tour.cover || bytes === undefined) {
      throw new ApiError(ApiErrorCode.noCover, `The tour ${input.id} has no cover image.`);
    }
    return { mediaType: tour.cover.mediaType, bytes };
  }

  /** The tour as a `.xtour` package, and a file name for it. */
  /** What to fix or look at before the tour is shared (plan, section 13). */
  async checkTour(input: TourIdInput): Promise<CheckTourResult> {
    const tour = await this.tour(input.id);
    const known = new Set(this.xplanePool().map((airport) => airport.ident));
    return {
      id: tour.id,
      findings: checkTour(tour, {
        now: this.now(),
        knows: (ident) => known.has(ident),
        languages: this.options.languages?.() ?? BuiltInLocales,
      }),
    };
  }

  /** `until`: when several are exported, the time by which the ground is looked up for all. */
  async exportPackage(
    input: TourIdInput,
    until?: number,
  ): Promise<{ name: string; bytes: Uint8Array }> {
    const tour = await this.tour(input.id);
    const highestGround = await this.highestGround(tour, until === undefined ? {} : { until });
    const now = this.now();
    return {
      name: `${fileSlug(tour.name)}.xtour`,
      bytes: writePackage(tour, {
        now,
        cycleAt: now,
        icaoOf: await this.icaoCodes(),
        highestGround,
        ...(tour.cover
          ? await this.library()
              .readCover(tour.id, tour.cover.mediaType)
              .then((bytes) =>
                bytes === undefined || !tour.cover
                  ? {}
                  : { cover: { mediaType: tour.cover.mediaType, bytes } },
              )
          : {}),
      }),
    };
  }

  /** Reads a `.xtour` package into the library (PackageError when it is refused). */
  async importPackage(bytes: Uint8Array): Promise<ImportTourResult> {
    const library = this.library();
    const read = readPackage(bytes);
    const warnings: ImportWarning[] = read.skipped.map((file) => ({
      code: ImportWarningCode.skippedFile,
      file,
    }));
    let tour = read.tour;
    const pool = new Map(
      this.options.airports.generatorPool().map((airport) => [airport.ident, airport]),
    );
    let resolved = true;
    for (const stop of uniqueStops(tour)) {
      // The tour's own field, where its plan put it: X-Plane may give the
      // ident to an airport elsewhere. Routing keeps it as it is.
      if (stop.notInXPlane === true) continue;
      const airport = pool.get(stop.ident);
      if (airport === undefined) {
        resolved = false;
        warnings.push({ code: ImportWarningCode.unresolvedAirport, ident: stop.ident });
        continue;
      }
      const moved = roughNm(stop, airport);
      if (moved > MovedNm) {
        warnings.push({ code: ImportWarningCode.airportMoved, ident: stop.ident, nm: moved });
      }
      if (airport.name !== stop.name) {
        warnings.push({ code: ImportWarningCode.airportRenamed, ident: stop.ident });
      }
      if (!airport.installedScenery && !airport.gateway3d && airport.sceneryFolder !== true) {
        warnings.push({ code: ImportWarningCode.noScenery, ident: stop.ident });
      }
    }
    if (resolved) {
      const recalculated = this.reroute(
        tour,
        tour.stops.map((stop) => stop.ident),
        { provenance: tour.provenance, keepVersion: true },
      );
      const change = recalculated.totals.totalNm - tour.totals.totalNm;
      if (Math.abs(change) > ChangedNm) {
        warnings.push({ code: ImportWarningCode.distanceChanged, nm: change });
      }
      tour = { ...recalculated, updatedAt: tour.updatedAt };
    } else {
      warnings.push({ code: ImportWarningCode.notRecalculated });
    }

    // The cover comes only as a checked image the manifest vouches for.
    const coverBytes = tour.cover ? read.media[coverPackageName(tour.cover.mediaType)] : undefined;
    const cover =
      tour.cover && coverBytes !== undefined && coverMediaType(coverBytes) === tour.cover.mediaType
        ? { ...tour.cover, version: coverVersion(coverBytes) }
        : null;
    tour = { ...tour, cover };
    const keepCover = async (id: string): Promise<void> => {
      if (cover === null || coverBytes === undefined) await library.removeCover(id);
      else await library.writeCover(id, cover.mediaType, coverBytes);
    };

    const existing = await library.get(tour.id);
    if (existing === undefined) {
      await library.create(tour);
      await keepCover(tour.id);
      return { tour, action: ImportAction.created, warnings };
    }
    if (compareVersions(tour.version, existing.version) > 0) {
      // The legs that did not change keep what was flown on them.
      const replacement = {
        ...tour,
        progress: keepProgress(existing.progress, tour.legs, this.now()),
        favorite: existing.favorite,
      };
      await library.update(replacement);
      await keepCover(replacement.id);
      return { tour: replacement, action: ImportAction.replaced, warnings };
    }
    const copy = { ...tour, id: this.newId() };
    await library.create(copy);
    await keepCover(copy.id);
    return { tour: copy, action: ImportAction.copied, warnings };
  }

  /** An empty free-route tour, for `reroute` to fill with a route. */
  private skeletonTour(options: {
    readonly name: string;
    readonly aircraft: AircraftClass;
    readonly rules: TourRules;
    readonly plannedAt: string;
    readonly source: TourSource;
    readonly tags?: readonly string[];
    readonly description?: string;
    readonly settings?: Partial<Tour['settings']>;
  }): Tour {
    const at = this.now().toISOString();
    const { aircraft } = options;
    return {
      schemaVersion: TourFormat.schemaVersion,
      id: this.newId(),
      version: TourFormat.firstVersion,
      name: options.name,
      description: options.description ?? '',
      type: TourType.free,
      tags: [...(options.tags ?? [])],
      favorite: false,
      author: { name: null, source: options.source },
      createdAt: at,
      updatedAt: at,
      aircraft: { classId: aircraft.id, profile: aircraft },
      plannedAt: options.plannedAt,
      settings: {
        avoidHubs: aircraft.avoidHubs,
        allowClosed: false,
        allowMilitary: false,
        countries: [],
        legMinNm: aircraft.legNm.min,
        legMaxNm: aircraft.legNm.max,
        ...options.settings,
      },
      generation: null,
      stops: [],
      legs: [],
      rules: options.rules,
      sideLoops: [],
      event: null,
      totals: { totalNm: 0, flightMinutes: 0, days: 0 },
      score: null,
      warnings: [],
      provenance: this.tourProvenance(),
      progress: {
        status: TourStatus.planned,
        completedLegs: [],
        legs: [],
        startedAt: null,
        completedAt: null,
      },
    };
  }

  /**
   * The airport a scenery is for, spelt as the database has it; one the
   * database lacks stays as typed, in capitals: the scenery may bring it.
   */
  private sceneryIdent(ident: string): string {
    const typed = ident.trim();
    const airport =
      this.options.airports.airport(typed) ?? this.options.airports.airport(typed.toUpperCase());
    return airport?.ident ?? typed.toUpperCase();
  }

  /**
   * A touch and go or a low pass is at an airport of the database: its
   * place, name and elevation come from there, whatever the caller sent.
   * Other points stay as given.
   */
  private airportPoint(point: TourWaypoint): TourWaypoint {
    if (point.action === undefined) {
      const { ident, name, latitude, longitude, radiusNm } = point;
      return { ident, name, latitude, longitude, radiusNm };
    }
    const ident = point.ident?.trim().toUpperCase() ?? '';
    const airport = this.options.airports.generatorPool().find((each) => each.ident === ident);
    if (airport === undefined) {
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(
            ApiErrorCode.notFound,
            `No airport ${ident || '(no ident)'} in the database.`,
          )
        : new ApiError(ApiErrorCode.notUsable, `${ident} is not a land airport.`);
    }
    return {
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      radiusNm: null,
      action: point.action,
      ...(airport.elevationFeet === undefined ? {} : { elevationFeet: airport.elevationFeet }),
    };
  }

  /** The tour through `route`, every figure worked out again. */
  private reroute(
    tour: Tour,
    route: readonly string[],
    options: {
      readonly plannedAt?: string;
      readonly added?: readonly string[];
      readonly provenance?: TourProvenance;
      readonly keepVersion?: boolean;
      /** Each leg's waypoints; absent: those of the tour's legs between the same airports. */
      readonly paths?: readonly (readonly GeoPoint[] | undefined)[];
      /** Fields X-Plane does not have, by the ident the route names them. */
      readonly notInXPlane?: ReadonlyMap<string, GeneratorAirport>;
      /** Where each stop of the route was in the tour (applyEditsWithOrigins). */
      readonly stopOrigins?: readonly (number | undefined)[];
    },
  ): Tour {
    const pool = this.options.airports.generatorPool();
    const byIdent = new Map(pool.map((airport) => [airport.ident, airport]));
    // The tour's own fields come first: X-Plane may give the same ident to
    // an airport elsewhere.
    const own = new Map(options.notInXPlane ?? []);
    for (const stop of tour.stops) {
      const known = byIdent.get(stop.ident);
      // Back in the database (its scenery is in a folder, or installed): that one.
      if (known !== undefined && greatCircleDistanceNm(stop, known) <= SameIdentNm) continue;
      if (stop.notInXPlane === true && !own.has(stop.ident)) {
        own.set(stop.ident, airportNotInXPlane(stop));
      }
    }
    const airports = route.map((ident): GeneratorAirport => {
      const airport = own.get(ident) ?? byIdent.get(ident);
      if (airport !== undefined) return airport;
      throw this.options.airports.airport(ident) === undefined
        ? new ApiError(ApiErrorCode.notFound, `No airport ${ident} in the database.`)
        : new ApiError(ApiErrorCode.notUsable, `${ident} is not a land airport.`);
    });
    const performance = tour.aircraft.performance;
    // The pilot's own cruise speed times the legs, when their file gives one.
    const aircraft =
      performance?.cruiseKts == null
        ? tour.aircraft.profile
        : { ...tour.aircraft.profile, cruiseKts: performance.cruiseKts };
    const settings = tour.settings;
    const rules = {
      aircraft,
      avoidHubs: settings.avoidHubs,
      allowClosed: settings.allowClosed,
      allowMilitary: settings.allowMilitary,
      countries: settings.countries,
    };
    const plannedAt = options.plannedAt ?? tour.plannedAt;
    const context = routeContext({
      aircraft,
      plannedAt: new Date(plannedAt),
      legMin: settings.legMinNm,
      legMax: settings.legMaxNm,
      avoidHubs: settings.avoidHubs,
      chosen: userChosen(tour, options.added),
      alternatePool: pool.filter((airport) => canBeAlternate(airport, rules)),
      customs: tour.rules.customs === true,
      runwayNeed: performance,
    });
    // The waypoints of the same old leg rerouteTour keeps the words of:
    // both follow legOrigins, so a leg's path and its words stay together.
    const pairs = route.slice(1).map((to, index) => ({ from: route[index] ?? '', to }));
    const paths =
      options.paths ??
      legOrigins(tour.legs, pairs, options.stopOrigins).map((at) =>
        at === undefined ? undefined : tour.legs[at]?.waypoints,
      );
    const rerouted = rerouteTour(tour, airports, (list) => buildRoute(list, context, paths), {
      now: this.now(),
      provenance: options.provenance ?? this.tourProvenance(),
      ...(options.plannedAt === undefined ? {} : { plannedAt: options.plannedAt }),
      ...(options.added === undefined ? {} : { added: options.added }),
      ...(options.stopOrigins === undefined ? {} : { stopOrigins: options.stopOrigins }),
    });
    return options.keepVersion === true ? { ...rerouted, version: tour.version } : rerouted;
  }

  /** The code X-Plane's FMS knows an airport by, for the FMS plans (XPA000B is PAUT). */
  private async icaoCodes(): Promise<IcaoCodeOf> {
    const known = await this.options.navdata?.loadAirportCodes();
    return (ident) => airportFmsCode(this.options.airports.airport(ident), known);
  }

  /**
   * The highest ground under each leg, feet; undefined where it is not
   * known: no lookup, a leg too long, the service down or the time up. An
   * export never fails or waits long for it.
   */
  private async highestGround(
    tour: Tour,
    options: { readonly only?: number; readonly until?: number } = {},
  ): Promise<(number | undefined)[]> {
    const lookup = this.options.legTerrain;
    const found: (number | undefined)[] = tour.legs.map(() => undefined);
    if (lookup === undefined) return found;
    const until = options.until ?? Date.now() + GroundLookupMs;
    for (const [index, leg] of tour.legs.entries()) {
      const from = tour.stops[index];
      const to = tour.stops[index + 1];
      if (options.only !== undefined && options.only !== index) continue;
      // A leg with an IFR route flies its planned level.
      if (from === undefined || to === undefined || leg.ifr !== undefined) continue;
      const left = until - Date.now();
      if (left <= 0) break;
      let timer: NodeJS.Timeout | undefined;
      try {
        const strip = await Promise.race([
          lookup({ from, to, via: legVia(leg) }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('The ground took too long')), left);
          }),
        ]);
        found[index] = strip?.highest.elevationFeet;
      } catch {
        break;
      } finally {
        clearTimeout(timer);
      }
    }
    return found;
  }

  /**
   * Little Navmap remembers the folder of the plan opened last, which is a
   * tour's own folder once one of its plans was: the folder above it then,
   * not a tour's folder inside a tour's.
   */
  private async littleNavmapBase(): Promise<string | undefined> {
    let base = await this.options.littleNavmapFolder?.();
    if (base === undefined) return undefined;
    const { tours } = await this.library().list();
    const slugs = new Set(tours.map((entry) => fileSlug(entry.name)));
    while (slugs.has(path.basename(base)) && path.dirname(base) !== base) base = path.dirname(base);
    return base;
  }

  /** Where a tour's Little Navmap plans go: a folder per tour. */
  private async plansFolder(tour: Tour, folder?: string): Promise<string> {
    const base = folder ?? (await this.littleNavmapBase());
    if (base === undefined) {
      throw new ApiError(
        ApiErrorCode.noLittleNavmap,
        "Little Navmap's folder for flight plans is not known here.",
      );
    }
    return path.join(base, fileSlug(tour.name));
  }

  private library(): TourLibrary {
    const library = this.options.tours;
    if (library === undefined) {
      throw new ApiError(ApiErrorCode.noTourStore, 'Tours are not available here.');
    }
    return library;
  }

  private async tour(id: string): Promise<Tour> {
    const tour = await this.library().get(id);
    if (tour === undefined) throw this.noSuchTour(id);
    return this.withInstalledFields(tour);
  }

  /** The airport of that ident where the stop is, not a namesake elsewhere. */
  private airportAt(stop: Pick<TourStop, 'ident' | 'latitude' | 'longitude'>) {
    const airport = this.options.airports.airport(stop.ident);
    return airport !== undefined && greatCircleDistanceNm(stop, airport) <= SameIdentNm
      ? airport
      : undefined;
  }

  /**
   * A stop saved as "not in X-Plane" loses the mark, and its warning, once
   * X-Plane has the airport: the pilot has installed the scenery since.
   */
  private withInstalledFields(tour: Tour): Tour {
    const installed = new Set(
      tour.stops
        .filter((stop) => {
          if (stop.notInXPlane !== true) return false;
          const airport = this.airportAt(stop);
          return airport !== undefined && airport.notInXPlane !== true;
        })
        .map((stop) => stop.ident),
    );
    if (installed.size === 0) return tour;
    return {
      ...tour,
      stops: tour.stops.map((stop) => {
        if (!installed.has(stop.ident)) return stop;
        const found: { -readonly [Key in keyof TourStop]: TourStop[Key] } = { ...stop };
        delete found.notInXPlane;
        return found;
      }),
      warnings: tour.warnings.filter(
        (warning) =>
          warning.code !== WarningCode.notInXPlane || !installed.has(warning.ident ?? ''),
      ),
    };
  }

  /** The tour's airports that X-Plane does not have now, in the order flown. */
  private missingInXPlane(tour: Tour): string[] {
    const missing = tour.stops.filter(
      (stop) => stop.notInXPlane === true || this.airportAt(stop)?.notInXPlane === true,
    );
    return [...new Set(missing.map((stop) => stop.ident))];
  }

  /** Changes the tour as it is on disk now (`TourLibrary.modify`); the new tour. */
  private async change(id: string, change: (current: Tour) => Tour | Promise<Tour>): Promise<Tour> {
    const tour = await this.library().modify(id, change);
    if (tour === undefined) throw this.noSuchTour(id);
    return tour;
  }

  private noSuchTour(id: string): ApiError {
    return new ApiError(ApiErrorCode.noSuchTour, `No tour ${id} in the library.`);
  }

  private newId(): string {
    return (this.options.newId ?? randomUUID)();
  }

  private tourProvenance(): TourProvenance {
    const provenance = this.calculated();
    return {
      application: `${Application.displayName} ${Application.version}`,
      sources: provenance.sources,
      method: provenance.method ?? null,
      at: provenance.at,
    };
  }

  private sourced(): Provenance {
    return sourcedAirports(this.options.airports.ourAirportsSnapshot(), this.now());
  }

  private calculated(): Provenance {
    return calculatedRoutes(this.options.airports.ourAirportsSnapshot(), this.now());
  }
}

function uniqueStops(tour: Tour): Tour['stops'] {
  return [...new Map(tour.stops.map((stop) => [stop.ident, stop])).values()];
}

/** Short distances in nautical miles (equirectangular; enough to see a move). */
function roughNm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const x =
    (b.longitude - a.longitude) * Math.cos(((a.latitude + b.latitude) * Half) / DegreesPerRadian);
  const y = b.latitude - a.latitude;
  return Math.hypot(x, y) * NmPerDegree;
}

/** Semantic versions: negative, zero or positive as `a` is older, the same or newer. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.split('.').map(Number);
  const [x, y] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(x.length, y.length); index += 1) {
    const difference = (x[index] ?? 0) - (y[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** "Grand tour UA" when the grand tour has no name of its own; its size is shown beside it. */
const GrandTourWord = 'Grand tour';
/** The name of the pilot's own route list when they give none. */
const OwnRoutesWord = 'My routes';
/** An event tour's first leg leaves at this time of day, UTC, before any shift. */
const EventDepartureTime = '07:00:00Z';

/** A grand tour needs countries or a drawn area. */
function needsArea(request: GrandTourRequest): void {
  if (request.countries.length === 0 && request.polygon === undefined) {
    throw new ApiError(ApiErrorCode.badGrandTour, 'Choose a country or draw an area on the map.');
  }
}

/** The zip of a whole series for a catalog. */
const SeriesPackageFile = {
  description: 'SERIES.md',
  extension: '.zip',
  fallbackName: 'series',
} as const;

/** Digits of a series tour's number in its name: "Grass loops 07". */
const SeriesNumberDigits = 2;

export interface SeriesPreview extends WithProvenance {
  /** Complete: the seed and the time drawn, to send back with `createSeries`. */
  readonly template: SeriesTemplate;
  readonly entries: readonly SeriesEntry[];
}

export interface SeriesTourView extends SeriesTourRef {
  /** Null when the tour was deleted from the library. */
  readonly name: string | null;
  readonly route: readonly string[];
  readonly totalNm: number | null;
  readonly legs: number;
  readonly completedLegs: number;
  readonly status: TourStatus | null;
  /** False: made by the series and not looked over yet. */
  readonly reviewed: boolean;
}

export interface SeriesView {
  readonly series: Series;
  readonly tours: readonly SeriesTourView[];
}

/** An airline tour before it is saved (plan, section 22.1). */
export interface AirlineTourPlan {
  readonly stops: readonly AirlineChainStop[];
  readonly stages: readonly GrandStagePlan[];
  /** Airline routes flown. */
  readonly routes: number;
  /** Positioning legs, connecting stops included. */
  readonly positioning: number;
  /** Positioning legs no connecting stops bridged. */
  readonly jumps: number;
  /** Routes left out: an airport not in the database. */
  readonly unknown: readonly (readonly [string, string])[];
  /** Out-and-backs: routes left out because they do not touch the hub. */
  readonly skipped: readonly (readonly [string, string])[];
  readonly legs: number;
  readonly distanceNm: number;
  /** At the class's cruise speed, without taxi or climb. */
  readonly flightMinutes: number;
  /** Flown as the airline's fleet: the routes and parts of each aircraft. */
  readonly fleet?: readonly AirlineFleetPart[];
}

export interface ToursForAircraft {
  readonly profile: string;
  /** What the profile asks of a runway; null: any length. */
  readonly minRunwayMeters: number | null;
  /** The tours it cannot fly all of, with the airports it cannot use. */
  readonly unfit: readonly { readonly tourId: string; readonly airports: readonly string[] }[];
}

export interface AirlineFleetPart {
  readonly aircraftClass: AircraftClassId;
  readonly routes: number;
  readonly parts: number;
}

export interface AirlineTourPreview extends AirlineTourPlan, WithProvenance {
  readonly airline: { readonly code: string; readonly name: string };
}

export interface GrandTourPreview extends GrandTourPlan, WithProvenance {
  readonly request: GrandTourRequest;
}

/** Legs of these tours flown to their destination (a diversion did not fly the route). */
function stageRoutes(tours: readonly Tour[]): [string, string][] {
  return tours.flatMap((tour) =>
    tour.progress.legs
      .filter((leg) => leg.outcome === LegOutcome.completed)
      .map((leg): [string, string] => [leg.from, leg.to]),
  );
}

/** The stored request: defaults filled in, codes in upper case. */
function grandTourRequest(input: GrandTourRequestInput): GrandTourRequest {
  return {
    countries: input.countries.map((code) => code.toUpperCase()),
    regions: input.regions.map((code) => code.toUpperCase()),
    aircraftClass: input.aircraftClass,
    start: input.start.trim().toUpperCase(),
    returnHome: input.returnHome,
    stageLegs: input.stageLegs,
    ...(input.polygon === undefined
      ? {}
      : { polygon: input.polygon.map(([longitude, latitude]) => [longitude, latitude] as const) }),
    ...(input.stageBy === undefined ? {} : { stageBy: input.stageBy }),
    ...(input.stageHours === undefined ? {} : { stageHours: input.stageHours }),
    skipVisited: input.skipVisited,
    onlyInstalledScenery: input.onlyInstalledScenery,
    folderScenery: input.folderScenery ?? FolderScenery.prefer,
    avoidHubs: input.avoidHubs ?? AircraftClasses[input.aircraftClass].avoidHubs,
    allowClosed: input.allowClosed,
    allowMilitary: input.allowMilitary,
    ...(input.clearCustoms === true ? { clearCustoms: true } : {}),
  };
}

/** What importing a timetable gives back. */
export interface TimetableImport {
  readonly timetable: Timetable;
  readonly saved: boolean;
  /** Lines to look at again with the pilot. */
  readonly findings: readonly TimetableFinding[];
  /** The airport pairs, for plan_airline_tour. */
  readonly routes: readonly [string, string][];
  /** The source line for plan_airline_tour. */
  readonly source: string;
}

export interface TimetableSummary {
  readonly id: string;
  readonly title: string;
  readonly validFrom: string | null;
  readonly validTo: string | null;
  readonly lines: number;
  readonly routes: number;
  readonly updatedAt: string;
  /** One that comes with the app (VEKTARO's archived schedules), not the pilot's. */
  readonly builtIn: boolean;
  /** The airport every line leaves from (an airport board); null when they leave from several. */
  readonly origin: string | null;
}

/** The airport every line leaves from; null when they leave from several or none is matched. */
function timetableOrigin(lines: readonly TimetableLine[]): string | null {
  const origins = new Set(lines.map((line) => line.fromIdent));
  const [only] = origins;
  return origins.size === 1 && only !== undefined ? only : null;
}

/**
 * Where an airline comes when the list is browsed: those already opened,
 * then airlines with both codes (the ones that fly), then the rest
 * (reservation systems and the like, with an IATA code alone).
 */
function browseRank(airline: Airline, kept: ReadonlySet<string>): number {
  if (kept.has(airline.code)) return AirlineBrowseRank.opened;
  return airline.icao !== '' && airline.iata !== ''
    ? AirlineBrowseRank.flying
    : AirlineBrowseRank.other;
}
