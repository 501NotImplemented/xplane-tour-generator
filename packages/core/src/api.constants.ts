/**
 * The contract between the local server and its clients (the UI page, later
 * the CLI, the MCP server and the X-Plane plugin): paths, header names and
 * event names, declared once so both sides cannot drift apart.
 */
import type { SightDensity } from './sights/sights.constants';
import type { LocaleIssue } from './i18n/locale-validation';
import type { PilotStatistics } from './flight/pilot-statistics';
import type { ScoreWeights } from './generator/generator.constants';
import type {
  AirportStarts,
  FlightStart,
  FlightTimeKind,
  InitFlightOutcome,
} from './flight/init-flight';

export const ApiPath = {
  health: '/api/health',
  events: '/api/events',
  instanceOpenWindow: '/api/instance/open-window',
  /** POST { url }: another site's page, in the user's default browser. */
  openLink: '/api/open-link',
  settingsUiLanguage: '/api/settings/ui-language',
  settingsSightDensity: '/api/settings/sight-density',
  /** Which outside sources are set up; never their keys. */
  settingsSources: '/api/settings/sources',
  settingsCatalogs: '/api/settings/catalogs',
  /** The user's weights of the route score (section 4). */
  settingsScoreWeights: '/api/settings/score-weights',
  catalog: '/api/catalog',
  catalogInstall: '/api/catalog/install',
  catalogPreview: '/api/catalog/preview',
  settingsOpenAipKey: '/api/settings/sources/openaip-key',
  /** Where the logbook and the aircraft profiles are read from. */
  settingsPaths: '/api/settings/paths',
  /** GET: the scenery folders (SceneryFoldersStatus); POST { path }: choose one. */
  sceneryFolders: '/api/scenery-folders',
  /** POST { path }: forget a folder; its files stay. */
  sceneryFoldersRemove: '/api/scenery-folders/remove',
  /** POST { path? }: read one folder again, or all; progress arrives as events. */
  sceneryFoldersScan: '/api/scenery-folders/scan',
  /** GET ?idents=: of these airports, the scenery to install first (SceneryToInstall[]). */
  sceneryToInstall: '/api/scenery-folders/to-install',
  /** POST: the Windows dialog to pick a file or folder; answers the path picked. */
  settingsPickPath: '/api/settings/paths/pick',
  i18nLocales: '/api/i18n/locales',
  i18nResources: '/api/i18n/resources/:locale/:namespace',
  i18nReload: '/api/i18n/reload',
  xplaneStatus: '/api/xplane/status',
  xplanePluginInstall: '/api/xplane/plugin/install',
  xplaneFindAirports: '/api/xplane/find-airports',
  xplaneLoadLeg: '/api/xplane/load-leg',
  xplaneFlyLeg: '/api/xplane/fly-leg',
  xplaneLegStarts: '/api/xplane/leg-starts',
  airportSearch: '/api/airports/search',
  airport: '/api/airports/:ident',
  airportAbout: '/api/airports/:ident/about',
  areaOutline: '/api/areas/:code',
  metar: '/api/metar',
  /** GET ?idents=: the airports' TAFs (or the nearest station's), for the weather check. */
  taf: '/api/taf',
  legSights: '/api/legs/sights',
  legTerrain: '/api/legs/terrain',
  legReportingPoints: '/api/legs/reporting-points',
  legAirspaces: '/api/legs/airspaces',
  airportDatabase: '/api/airport-database',
  airportDatabaseRefresh: '/api/airport-database/refresh',
  countries: '/api/countries',
  /** Schengen members and the airports of entry the customs rule knows. */
  customs: '/api/customs',
  airportMap: '/api/airport-map',
  ourAirportsUpdate: '/api/airport-database/ourairports-update',
  generatorCandidates: '/api/generator/candidates',
  /** POST: Surprise Me, route candidates of a drawn request. */
  generatorSurprise: '/api/generator/surprise',
  /** POST: the $100 hamburger, out to a nearby field and back. */
  generatorHamburger: '/api/generator/hamburger',
  /** POST: places to eat near fields, from OpenStreetMap (on request). */
  fieldFood: '/api/food',
  /** POST: a route joined from pieces of a request's candidates (Hybrid Tour Builder). */
  generatorHybrid: '/api/generator/hybrid',
  /** POST: save a hybrid as a new tour. */
  tourHybrid: '/api/tours/hybrid',
  tours: '/api/tours',
  tourImport: '/api/tours/import',
  tour: '/api/tours/:id',
  tourEdits: '/api/tours/:id/edits',
  tourCopy: '/api/tours/:id/copy',
  tourReverse: '/api/tours/:id/reverse',
  tourPicture: '/api/tours/:id/picture',
  tourCover: '/api/tours/:id/cover',
  tourBooklet: '/api/tours/:id/booklet',
  tourFms: '/api/tours/:id/fms',
  /** POST: one Little Navmap plan per leg into Little Navmap's plan folder. */
  tourLnmpln: '/api/tours/:id/lnmpln',
  /** POST: IFR routes from X-Plane's navdata for the legs; DELETE: direct again. */
  tourIfr: '/api/tours/:id/ifr',
  /** POST: writes the leg's Little Navmap plan and opens it there. */
  tourLegLittleNavmap: '/api/tours/:id/legs/:leg/little-navmap',
  tourLegIvao: '/api/tours/:id/legs/:leg/ivao',
  /** POST: a tour from Little Navmap plans. */
  tourImportLnmpln: '/api/tours/import-lnmpln',
  planFolderPreview: '/api/tours/plan-folder/preview',
  cyclingEditions: '/api/cycling/editions',
  cyclingPreview: '/api/cycling/preview',
  cyclingTours: '/api/cycling/tours',
  cyclingWeeks: '/api/cycling/weeks',
  planFolderImport: '/api/tours/plan-folder/import',
  grandTours: '/api/grand-tours',
  grandTourPreview: '/api/grand-tours/preview',
  grandTour: '/api/grand-tours/:id',
  grandTourReplan: '/api/grand-tours/:id/replan',
  /** GET: the whole grand tour as one `.xtour`, its parts inside. */
  grandTourPackage: '/api/grand-tours/:id/package',
  /** POST: a whole grand tour's `.xtour` into the library. */
  grandTourImport: '/api/grand-tours/import',
  /** GET: the event catalog and the pilot's own (`?all=true` keeps past ones); POST: an own event. */
  eventCatalog: '/api/event-catalog',
  /** DELETE: an own event. */
  eventCatalogOne: '/api/event-catalog/:id',
  /** POST: a fly-in group, one event tour from each base. */
  flyIn: '/api/fly-in',
  /** GET `?query=`: airlines of the downloaded list. */
  airlines: '/api/airlines',
  /** POST: download the airline list again. */
  airlinesRefresh: '/api/airlines/refresh',
  /** POST `{file}`: read the pilot's Random Flight Database file as airline schedules. */
  airlineSchedules: '/api/airlines/schedules',
  /** POST: an airline's routes for an aircraft class (downloaded the first time). */
  airlineNetwork: '/api/airlines/network',
  /** POST: what an airline tour of the given routes would be; nothing is saved. */
  airlineTourPreview: '/api/airlines/tour/preview',
  /** POST: the airline tour saved as a grand tour, its parts as tours. */
  airlineTour: '/api/airlines/tour',
  series: '/api/series',
  seriesPreview: '/api/series/preview',
  seriesOne: '/api/series/:id',
  seriesMore: '/api/series/:id/more',
  seriesAdd: '/api/series/:id/tours',
  seriesRules: '/api/series/:id/rules',
  seriesPackage: '/api/series/:id/package',
  tourPackage: '/api/tours/:id/package',
  tourCheck: '/api/tours/:id/check',
  tourLegSelfReport: '/api/tours/:id/legs/:leg/self-report',
  tourTestFlight: '/api/tours/:id/test-flight',
  recorder: '/api/recorder',
  recorderActiveTour: '/api/recorder/active-tour',
  flights: '/api/flights',
  flight: '/api/flights/:id',
  pilotHistory: '/api/pilot/history',
  /** GET: X-Plane's logbook as read, newest flight first. */
  pilotLogbook: '/api/pilot/logbook',
  /** GET: the aircraft profiles; POST {id?, profile}: save one. */
  aircraftProfiles: '/api/aircraft-profiles',
  awards: '/api/awards',
  badges: '/api/badges',
  badgesSeen: '/api/badges/seen',
  /** POST {fileName, text}: a Little Navmap performance file into a new profile. */
  aircraftProfileImport: '/api/aircraft-profiles/import',
  /** DELETE: remove one. */
  aircraftProfile: '/api/aircraft-profiles/:id',
  aircraftProfileTourFit: '/api/aircraft-profiles/:id/tour-fit',
  /** GET: the pilot's timetables; POST {save, …}: check a timetable read from a picture, and save it. */
  timetables: '/api/timetables',
  /** GET: one timetable. */
  timetable: '/api/timetables/:id',
  /** POST: a ferry flight plan (Phase 9). */
  ferryPlan: '/api/ferry/plan',
  /** POST: plans a ferry flight and saves it as a tour. */
  ferrySave: '/api/ferry/save',
  /** GET: totals, places, groups, and the airline tours' progress. */
  pilotStatistics: '/api/pilot/statistics',
  /** GET: the companion's state; PUT {enabled}: turn it on or off. */
  companion: '/api/companion',
  /** POST: a new pairing code. */
  companionCode: '/api/companion/code',
  /** POST: forget every paired device. */
  companionForget: '/api/companion/forget',
} as const;

/** Path of one tour, or of an operation on it (`ApiPath.tourEdits`, …). */
export function tourPath(id: string, path: string = ApiPath.tour): string {
  return path.replace(':id', encodeURIComponent(id));
}

/** Path of the self-report of one leg (0-based) of a tour. */
export function selfReportPath(id: string, leg: number): string {
  return tourPath(id, ApiPath.tourLegSelfReport).replace(':leg', String(leg));
}

/** Path of one recorded flight. */
export function flightPath(id: string): string {
  return ApiPath.flight.replace(':id', encodeURIComponent(id));
}

/** Path of one airport's details. */
export function airportPath(ident: string): string {
  return ApiPath.airport.replace(':ident', encodeURIComponent(ident));
}

/** The booklet page's address: `/?booklet=<tour id>&lang=<language>`. */
export const BookletPage = {
  tourParameter: 'booklet',
  grandTourParameter: 'grand-booklet',
  languageParameter: 'lang',
  /** A tour award's certificate: `/?certificate=<tour id>&version=<version>`. */
  certificateParameter: 'certificate',
  versionParameter: 'version',
  /** A badge's certificate: `/?badge-certificate=<badge id>`. */
  badgeCertificateParameter: 'badge-certificate',
} as const;

/** Path of a badge's printable certificate, in the given UI language. */
export function badgeCertificatePagePath(badgeId: string, language: string): string {
  return `/?${new URLSearchParams({
    [BookletPage.badgeCertificateParameter]: badgeId,
    [BookletPage.languageParameter]: language,
  })}`;
}

/** Path of a tour award's printable certificate, in the given UI language. */
export function certificatePagePath(tourId: string, version: string, language: string): string {
  return `/?${new URLSearchParams({
    [BookletPage.certificateParameter]: tourId,
    [BookletPage.versionParameter]: version,
    [BookletPage.languageParameter]: language,
  })}`;
}

/** Path of a tour's printable booklet, in the given UI language. */
export function bookletPagePath(tourId: string, language: string): string {
  return `/?${new URLSearchParams({
    [BookletPage.tourParameter]: tourId,
    [BookletPage.languageParameter]: language,
  })}`;
}

/** Path of a grand tour's printable booklet, in the given UI language. */
export function grandBookletPagePath(grandTourId: string, language: string): string {
  return `/?${new URLSearchParams({
    [BookletPage.grandTourParameter]: grandTourId,
    [BookletPage.languageParameter]: language,
  })}`;
}

/** Path of what Wikipedia says about one airport. */
export function airportAboutPath(ident: string): string {
  return ApiPath.airportAbout.replace(':ident', encodeURIComponent(ident));
}

/** Path of a country's or region's outline. */
export function areaOutlinePath(code: string): string {
  return ApiPath.areaOutline.replace(':code', encodeURIComponent(code));
}

/** Files the app reads where the pilot keeps them (`ApiPath.settingsPaths`). */
export interface PathSettings {
  /** The logbook file or folder the pilot chose; null: X-Plane's own. */
  readonly logbook: string | null;
  /** The folder of `.lnmperf` files; null: none. */
  readonly aircraftProfiles: string | null;
  /** What is read now: the chosen logbook, else X-Plane's Output/logbooks. */
  readonly logbookRead: string | null;
  /** Logbook files found there. */
  readonly logbookFiles: number;
  /** Whether the profile folder is there. */
  readonly aircraftProfilesFound: boolean;
  /** The X-Plane folder saved; null: found again at the next start. */
  readonly xplane: string | null;
  /** The X-Plane folder in use since the app started. */
  readonly xplaneInUse: string | null;
}

/** Which outside sources the user has set up (`ApiPath.settingsSources`). */
export interface SourceSettings {
  readonly openAipKey: boolean;
}

/** The statistics page (`ApiPath.pilotStatistics`). */
export interface PilotStatisticsResponse extends PilotStatistics {
  /** Each airline tour's routes flown, in the tour or outside it. */
  readonly airlines: readonly {
    readonly id: string;
    readonly name: string;
    readonly airline: string;
    readonly total: number;
    readonly flown: number;
    readonly percent: number;
  }[];
}

/** The second-screen companion as the app shows it (`ApiPath.companion`). */
export interface CompanionStatus {
  readonly enabled: boolean;
  readonly running: boolean;
  readonly port: number;
  /** Where the tablet opens the page. */
  readonly urls: readonly string[];
  readonly code: { readonly code: string; readonly expiresAt: string } | null;
  readonly devices: number;
  /** Why the listener did not start (the port taken…). */
  readonly error: string | null;
}

/** How many sights a leg shows (`ApiPath.settingsSightDensity`). */
export interface SightDensitySettings {
  readonly density: SightDensity;
}

/** The user's score weights (`ApiPath.settingsScoreWeights`); {} is balanced. */
export interface ScoreWeightSettings {
  readonly weights: ScoreWeights;
}

/** Builds the concrete path of a namespace file for i18next's HTTP loading. */
export function i18nResourcesPath(locale: string, namespace: string): string {
  return ApiPath.i18nResources
    .replace(':locale', encodeURIComponent(locale))
    .replace(':namespace', encodeURIComponent(namespace));
}

export const ApiHeader = {
  /** Per-session token required for every request that changes state. */
  sessionToken: 'x-xtour-session-token',
} as const;

/** URL fragment parameter that hands the session token to the UI window. */
export const SessionTokenFragmentParameter = 'token';

/** Server-sent events pushed to connected UI pages. */
export const ServerEvent = {
  hello: 'hello',
  localesReloaded: 'locales-reloaded',
  uiLanguageChanged: 'ui-language-changed',
  xplaneStatus: 'xplane-status',
  airportDatabase: 'airport-database',
  /** The scenery folders changed, or are being read ({ scanning }). */
  sceneryFolders: 'scenery-folders',
  /** The recorder's status (RecorderStatus): state changes and finished flights. */
  recorder: 'recorder',
  /** Tours were added or changed outside the page (the test tours). */
  toursChanged: 'tours-changed',
  /** How far reading the pilot's schedules got (ScheduleImportProgress). */
  scheduleImport: 'schedule-import',
  /** How far adding the World VFR tours got (WorldToursProgress). */
  worldTours: 'world-tours',
} as const;
export type ServerEvent = (typeof ServerEvent)[keyof typeof ServerEvent];

export interface HealthResponse {
  readonly application: string;
  readonly version: string;
  readonly uptimeSeconds: number;
  readonly uiLanguage: string;
  /** Where the settings file was copied when it could not be read at start; null: read fine. */
  readonly settingsBackup?: string | null;
}

export interface LocaleSummary {
  readonly locale: string;
  readonly builtIn: boolean;
  /** Whether a user folder adds to or overrides this locale. */
  readonly userOverrides: boolean;
  /** Share of source keys this locale translates, 0 to 1. */
  readonly coverage: number;
}

export interface LocalesResponse {
  readonly sourceLocale: string;
  readonly locales: readonly LocaleSummary[];
  readonly issues: readonly LocaleIssue[];
}

/** The user's aircraft, as the plugin reads it (protocol 2). */
export interface XPlaneAircraft {
  /** ICAO type designator the author entered, e.g. "C172"; may be empty. */
  readonly icao: string;
  readonly tailNumber: string;
  /** The .acf file, relative to the X-Plane folder. */
  readonly relativePath: string;
  readonly maxWeightKg: number;
  /** Engines, from the .acf; absent from an older plugin or record. */
  readonly engines?: number;
  /** The gear retracts; absent from an older plugin or record. */
  readonly retractableGear?: boolean;
}

/** The companion plugin in X-Plane against the one the application ships (M6). */
export interface PluginInstallState {
  /** Version of the installed plugin; null when not installed, or installed before M6. */
  readonly installedVersion: string | null;
  /** Version the application can install; null when this build carries no plugin. */
  readonly bundledVersion: string | null;
  /** The bundled plugin is newer than the installed one, or the installed one is unknown. */
  readonly updateAvailable: boolean;
}

/** State of the link to the X-Plane plugin, as the UI shows it. */
export interface XPlaneLinkStatus {
  readonly installationPath: string | null;
  readonly pluginInstalled: boolean;
  readonly plugin: PluginInstallState;
  readonly connected: boolean;
  readonly pluginVersion: string | null;
  /** X-Plane version as reported by the SDK, e.g. 12441 (12.4.4 release 1). */
  readonly xplaneVersion: number | null;
  /** Latest telemetry sample: field name → value (see the dataref registry). */
  readonly lastTelemetry: Readonly<Record<string, number>> | null;
  /** The user's aircraft while connected. */
  readonly aircraft: XPlaneAircraft | null;
  /** Why the last plugin that tried to connect was refused, until one is accepted. */
  readonly refusal: string | null;
}

/** POST xplaneFindAirports: which of the idents X-Plane's navigation data has. */
export interface FindAirportsResponse {
  readonly found: readonly string[];
  readonly missing: readonly string[];
}

/** POST xplaneLoadLeg: the leg's flight plan is in the aircraft's FMS/GPS. */
export interface LoadLegResponse {
  readonly from: string;
  readonly to: string;
  /** The leg's airports X-Plane does not have until their scenery is installed. */
  readonly notInXPlane?: readonly string[];
}

/** POST xplaneLegStarts: where a leg's flight can start, and what is chosen if the user does not choose. */
export interface LegStartsResponse {
  readonly starts: AirportStarts;
  readonly suggested: FlightStart | null;
  /** The aircraft the flight will use: X-Plane's current one, else the last recorded. */
  readonly aircraftPath: string | null;
  /** A flight under way, which the new one would end; null when none. */
  readonly activeFlight: ActiveFlight | null;
  /** The destination, when X-Plane does not have it until its scenery is installed. */
  readonly notInXPlane?: readonly string[];
}

/** POST xplaneFlyLeg: start a new flight at the leg's departure (M8). */
export interface FlyLegRequest {
  readonly tourId: string;
  readonly leg: number;
  /** Omitted: the suggested start. */
  readonly start?: FlightStart | undefined;
  readonly time: FlightTimeKind;
  /**
   * The pilot agreed to end the flight under way: without it a leg is not
   * started while the aircraft taxis, flies or rolls out.
   */
  readonly replaceFlight?: boolean | undefined;
}

/** A flight under way in X-Plane, which starting a leg would end. */
export interface ActiveFlight {
  /** Taxiing out, in the air, or rolling out after landing. */
  readonly state: 'taxi-out' | 'airborne' | 'landing-roll';
  /** The airport it left, when known. */
  readonly departure: string | null;
  /** Time in the air so far; null when only telemetry was seen. */
  readonly airborneSeconds: number | null;
}

export interface FlyLegResponse {
  readonly outcome: InitFlightOutcome;
  readonly from: string;
  readonly to: string;
  readonly start: FlightStart;
  readonly aircraftPath: string;
}

/** The stages of reading the pilot's schedules. */
export const ScheduleImportStage = {
  /** Unpacking a Random Flight Database archive. */
  unpacking: 'unpacking',
  /** Reading file `index` of `total`. */
  reading: 'reading',
  /** Saving airline `index` of `total`. */
  saving: 'saving',
  /** Finished, or failed. */
  done: 'done',
} as const;
export type ScheduleImportStage = (typeof ScheduleImportStage)[keyof typeof ScheduleImportStage];

/** How far adding the World VFR tours that come with the app got. */
export interface WorldToursProgress {
  /** Tours handled so far, added or failed. */
  readonly done: number;
  /** Tours to add at this start. */
  readonly total: number;
  /** True with the last report. */
  readonly finished: boolean;
}

/** How far reading the pilot's schedules got. */
export interface ScheduleImportProgress {
  readonly stage: ScheduleImportStage;
  readonly index?: number;
  readonly total?: number;
  /** The file being read. */
  readonly file?: string;
}
