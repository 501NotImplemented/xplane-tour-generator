/**
 * The UI's access to the local server.
 *
 * The server hands the session token to this window in the URL fragment
 * (`#token=…`), which never travels over the network. It is kept in session
 * storage, so a reload keeps working, and removed from the address so it does
 * not end up in bookmarks or screenshots. Every state-changing request sends
 * it back in a header (plan, section 15).
 */
import {
  type AirlineSort,
  type RaceFormat,
  ApiHeader,
  ApiPath,
  SessionTokenFragmentParameter,
  type AirportDatabaseStatus,
  type AirportSummary,
  type HealthResponse,
  type LocalesResponse,
  airportMapUrl,
  airportPath,
  airportSearchUrl,
  type AirportAbout,
  type AreaOutline,
  type AirportDetail,
  type MetarReports,
  type LegReportingPoints,
  type LegAirspaces,
  type CatalogSettings,
  type CatalogView,
  type Sight,
  type GeoPoint,
  type RouteStrip,
  type SightDensity,
  type SourceSettings,
  type SceneryFoldersStatus,
  type SceneryToInstall,
  type FolderScenery,
  type PathSettings,
  type CompanionStatus,
  type TafReports,
  type PilotStatisticsResponse,
  type BadgesResponse,
  type TourAward,
  type AircraftPerformance,
  type AircraftProfile,
  type Timetable,
  type TimetableFinding,
  type RequiredPerformance,
  type FerryPlanView,
  type ScoreWeights,
  type HybridPreview,
  type HybridSection,
  type ScoreWeightSettings,
  airportAboutPath,
  areaOutlinePath,
  bookletPagePath,
  grandBookletPagePath,
  certificatePagePath,
  badgeCertificatePagePath,
  type AirportMapPoint,
  type AirportSearchFilters,
  type CountrySummary,
  type FindAirportsResponse,
  type FlightRecord,
  type FlightSummary,
  type GeneratorRequest,
  type GeneratorRequestInput,
  type GeneratorResult,
  type FlyLegRequest,
  type FlyLegResponse,
  type LegStartsResponse,
  type LoadLegResponse,
  type PilotHistory,
  type LogbookEntry,
  type RecorderStatus,
  type Tour,
  type TourEdit,
  type LegRules,
  type TourRules,
  type TourWaypoint,
  type TourBriefing,
  type TourScenery,
  type TourSummary,
  type XPlaneLinkStatus,
  flightPath,
  selfReportPath,
  tourPath,
  type CheckFinding,
  type GrandTourPlan,
  type GrandTourRequest,
  type GrandTourView,
  type Series,
  type SeriesEntry,
  type SeriesTemplate,
  type TourStatus,
  type CatalogEvent,
  type Airline,
  type AirlineRoute,
  type AircraftClassId,
  type FieldFood,
} from '@xtour/core';
import { markSessionExpired } from './session';

const ViaDecimals = 5;
/** Airports asked about in one address: it has a limit of its own. */
const ToInstallBatch = 300;
const TokenStorageKey = 'xtour.sessionToken';
/** The server's answer to a missing or wrong session token. */
const HttpForbidden = 403;
const HttpNotFound = 404;

/** What a tour checks its runways against: Little Navmap's open aircraft, a profile, or nothing. */
export type AircraftPerformanceChoice = 'littleNavmap' | { readonly profileId: string } | null;

export function captureSessionToken(): void {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get(SessionTokenFragmentParameter);
  if (token !== null) {
    sessionStorage.setItem(TokenStorageKey, token);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function writeHeaders(): HeadersInit {
  const token = sessionStorage.getItem(TokenStorageKey) ?? '';
  return { [ApiHeader.sessionToken]: token, 'content-type': 'application/json' };
}

/** A refused request: the server's words, and its error code when it gave one. */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export async function expectOk(response: Response): Promise<Response> {
  if (response.status === HttpForbidden) markSessionExpired();
  if (!response.ok) {
    // A refusal comes with words (`{ error: "…" }`) and often a code the page translates.
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown; code?: unknown } | undefined;
    throw new ApiRequestError(
      typeof body?.error === 'string' ? body.error : `${response.url}: HTTP ${response.status}`,
      typeof body?.code === 'string' ? body.code : undefined,
    );
  }
  return response;
}

/** Where airline routes come from (TourApi's AirlineSourceInfo). */
export interface AirlineSource {
  readonly name: string;
  readonly site: string;
  readonly license: string;
  readonly caveat: string;
  /** OpenFlights' historic routes (2014). */
  readonly historic: boolean;
  /** The pilot's own schedules file (Random Flight Database or OpenSky's flight lists). */
  readonly schedules?: boolean;
  readonly scheduleKind?: 'rfdb' | 'opensky';
}

/** Which airlines the Airline tab shows. */
export type AirlineSourceMode = 'current' | 'historic' | 'schedules' | 'board';

/** The airline's code in each source that has it (the merged list). */
export type AirlineSources = { readonly [source in AirlineSourceMode]?: string };

export interface AirlineSearch {
  readonly fetchedAt: string | null;
  readonly source: AirlineSource;
  /** How many the search found; a page of them is listed. */
  readonly total: number;
  readonly airlines: ListedAirline[];
  /** The countries of the airlines the words find, with how many each. */
  readonly countries?: readonly { readonly country: string; readonly count: number }[];
  /** The merged list: when each source was downloaded or read; null: not yet. */
  readonly sourceDates?: {
    readonly current: string | null;
    readonly historic: string | null;
    readonly schedules: string | null;
    readonly scheduleKind?: 'rfdb' | 'opensky';
  };
}

/**
 * An airline in the list: base and routes from its own routes once
 * downloaded, else OpenFlights' of 2014 (`factsOf2014`).
 */
export interface ListedAirline extends Airline {
  /** The merged list: unique, and the airline's code in each source that has it. */
  readonly id?: string;
  readonly sources?: AirlineSources;
  readonly base?: string;
  readonly routes?: number;
  readonly factsOf2014?: boolean;
  /** No routes to tell: the base is the airline's hub on Wikidata. */
  readonly baseOfWikidata?: boolean;
  /** All its hubs on Wikidata, when the base is Wikidata's. */
  readonly hubs?: readonly string[];
}

/** A flight on a route as a schedule or a board gives it. */
export interface RouteDeparture {
  readonly from: string;
  readonly to: string;
  readonly flightNumber: string;
  /** 1 Monday … 7 Sunday; empty: not known. */
  readonly days: readonly number[];
  readonly departs: string;
  /** The time is UTC, not local. */
  readonly utc?: boolean;
  readonly board?: BoardRef;
}

/** A board that comes with the app by airport and season, or the pilot's own by its title. */
export type BoardRef =
  | { readonly origin: string; readonly season: 'summer' | 'winter'; readonly year: number }
  | { readonly title: string };

export interface AirlineNetwork {
  /** Routes added to the data from another source, which it names. */
  readonly addedFrom?: { readonly title: string; readonly url: string; readonly license: string };
  readonly airline: Airline;
  readonly fetchedAt: string;
  readonly source: AirlineSource;
  readonly hubs: string[];
  readonly hubsOnly: boolean;
  readonly allRoutes: number;
  readonly routes: (AirlineRoute & {
    readonly sources?: readonly AirlineSourceMode[];
    /** The flights schedules and boards give the route, with days and time. */
    readonly departures?: readonly RouteDeparture[];
  })[];
  /** The merged network: each source's routes and when they were fetched. */
  readonly parts?: readonly {
    readonly source: AirlineSourceMode;
    readonly info: AirlineSource;
    readonly fetchedAt: string;
    /** The boards the routes come from, the latest first. */
    readonly boards?: readonly BoardRef[];
  }[];
  /** 2014's routes are there to add (with2014). */
  readonly has2014?: boolean;
  readonly airports: { ident: string; name: string; latitude: number; longitude: number }[];
}

/** An own event as the server takes it (AddEventInput). */
export interface OwnEventBody {
  readonly name: string;
  readonly ident: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly url?: string;
}

/** What the ferry planner asks for (POST /api/ferry/plan). */
export interface FerryRequest {
  readonly departure: string;
  readonly destination: string;
  readonly profileId: string;
  readonly aircraftClass: AircraftClassId;
  readonly reserveMinutes?: number;
  readonly reservePercent?: number;
  readonly crewDayHours?: number;
}

export async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  // No content type without a body: the server refuses an empty JSON body.
  const token = sessionStorage.getItem(TokenStorageKey) ?? '';
  const init: RequestInit = { method, headers: { [ApiHeader.sessionToken]: token } };
  if (body !== undefined) {
    init.headers = writeHeaders();
    init.body = JSON.stringify(body);
  }
  return (await expectOk(await fetch(path, init))).json() as Promise<T>;
}

/** What the grand tour form sends; the server fills in what is left out. */
/** Plans written to disk (TourApi's ExportFmsResult). */
export interface ExportedPlans {
  readonly folder: string;
  readonly files: readonly string[];
  /** Airports X-Plane does not have until their scenery is installed. */
  readonly notInXPlane?: readonly string[];
}

export type GrandTourRequestBody = Omit<GrandTourRequest, 'avoidHubs'> & {
  readonly avoidHubs?: boolean;
};

export interface GrandTourPreview extends GrandTourPlan {
  readonly request: GrandTourRequest;
}

/** What the series form sends; the server draws the seed and takes the time when absent. */
export type SeriesTemplateBody = Omit<SeriesTemplate, 'seed' | 'plannedAt'> & {
  readonly seed?: number;
  readonly plannedAt?: string;
};

export interface SeriesPreview {
  readonly template: SeriesTemplate;
  readonly entries: readonly SeriesEntry[];
}

export interface SeriesSummary {
  readonly id: string;
  readonly name: string;
  readonly countries: readonly string[];
  readonly base: string | null;
  readonly tours: number;
  readonly updatedAt: string;
}

export interface SeriesView {
  readonly series: Series;
  readonly tours: readonly {
    readonly index: number;
    readonly tourId: string;
    readonly name: string | null;
    readonly route: readonly string[];
    readonly totalNm: number | null;
    readonly legs: number;
    readonly completedLegs: number;
    readonly status: TourStatus | null;
    readonly reviewed: boolean;
  }[];
}

/** An airline tour to plan (TourApi.createAirlineTour). */
export interface AirlineTourBody {
  /** Absent: the pilot's own route list. */
  readonly code?: string;
  readonly historic?: boolean;
  readonly schedules?: boolean;
  /** The merged list: the airline's code in each source. */
  readonly sources?: AirlineSources;
  readonly style?: 'chain' | 'out-and-back';
  /** Absent: each route with the aircraft the airline would fly it with. */
  readonly aircraftClass?: AircraftClassId;
  readonly routes: readonly (readonly [string, string])[];
  readonly start?: string;
  readonly partLegs: number;
  readonly name?: string;
  /** Where the routes come from (a timetable). */
  readonly source?: string;
  /** A saved timetable: its legs leave on the days and at the times printed. */
  readonly timetableId?: string;
}

/** A timetable as the pilot edits it: the record without its id and dates. */
export type TimetableDraft = Omit<
  Timetable,
  'format' | 'formatVersion' | 'id' | 'createdAt' | 'updatedAt'
> & { readonly id?: string };

/** What checking (and saving) a timetable gives back (TourApi.importTimetable). */
export interface TimetableCheck {
  readonly timetable: Timetable;
  readonly saved: boolean;
  readonly findings: readonly TimetableFinding[];
  readonly routes: readonly [string, string][];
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
  /** One that comes with the app, not the pilot's. */
  readonly builtIn: boolean;
  /** The airport every line leaves from; null when several. */
  readonly origin: string | null;
}

/** What an airline tour would be (TourApi.previewAirlineTour). */
/** A file of a folder of plans, read by the page (a folder dropped or picked in the browser). */
export interface FolderFileBody {
  readonly path: string;
  readonly text: string;
  readonly modifiedMs: number;
}

/** Where a folder of plans comes from: a folder on disk, or its files. */
export type PlanFolderSource =
  | { readonly folder: string }
  | { readonly name: string; readonly files: readonly FolderFileBody[] };

export interface PlanFolderLeg {
  readonly id: string;
  readonly file: string;
  readonly from: string;
  readonly to: string;
  readonly fromName: string;
  readonly toName: string;
}

/** One tour of a folder, as it would be imported. */
export interface PlanFolderTour {
  readonly folder: string;
  readonly suggestedName: string;
  readonly description: string;
  readonly legs: readonly PlanFolderLeg[];
  readonly gaps: readonly number[];
  readonly duplicates: readonly string[];
  readonly skipped: readonly string[];
  readonly failed: readonly { readonly file: string; readonly message: string }[];
  readonly aircraftType: string | null;
  readonly aircraftClass: AircraftClassId | null;
  readonly profileId: string | null;
  readonly profileName: string | null;
  readonly flown: readonly { readonly leg: number; readonly date: string }[];
  readonly existing: {
    readonly tourId: string;
    readonly name: string;
    readonly sameFolder: boolean;
    readonly legs: number;
    readonly legsFlown: number;
  } | null;
}

export interface PlanFolderPreview {
  readonly folder: string | null;
  readonly name: string;
  readonly tours: readonly PlanFolderTour[];
}

export interface PlanFolderChoice {
  readonly folder: string;
  readonly name: string;
  readonly description: string;
  readonly legs: readonly string[];
  readonly aircraftClass: AircraftClassId;
  readonly profileId?: string;
  readonly positioning: boolean;
  readonly markFlown: boolean;
  readonly update: boolean;
}

export interface PlanFolderImported {
  readonly results: readonly {
    readonly folder: string;
    readonly tour: Tour;
    readonly warnings: ImportWarning[];
    readonly updated: boolean;
    readonly flownLegs: number;
  }[];
}

export interface ToursForAircraft {
  readonly profile: string;
  readonly minRunwayMeters: number | null;
  readonly unfit: readonly { readonly tourId: string; readonly airports: readonly string[] }[];
}

export interface AirlineTourPreview {
  readonly airline: { readonly code: string; readonly name: string };
  readonly stops: readonly { readonly ident: string; readonly positioning: boolean }[];
  readonly stages: readonly unknown[];
  readonly routes: number;
  readonly positioning: number;
  readonly jumps: number;
  readonly unknown: readonly (readonly [string, string])[];
  readonly skipped: readonly (readonly [string, string])[];
  readonly legs: number;
  readonly distanceNm: number;
  readonly flightMinutes: number;
  /** Flown as the airline's fleet: routes and parts of each aircraft. */
  readonly fleet?: readonly {
    readonly aircraftClass: AircraftClassId;
    readonly routes: number;
    readonly parts: number;
  }[];
}

export interface GrandTourSummary {
  readonly id: string;
  readonly name: string;
  readonly countries: readonly string[];
  /** An airline tour: the airline's name. */
  readonly airline?: string;
  readonly targets: number;
  readonly stages: number;
  readonly updatedAt: string;
  /** A route someone else laid out: where it comes from. */
  readonly authored?: string;
  /** Made from a series template: the series' id. */
  readonly series?: string;
  /** The first stage with a cover or a photo: the card's picture. */
  readonly pictureTour?: {
    readonly id: string;
    readonly cover?: TourSummary['cover'];
    readonly picture?: TourSummary['picture'];
  };
  /** The airports in flying order, every stage's. */
  readonly route: readonly string[];
  readonly legs: number;
  readonly legsFlown: number;
  readonly totalNm: number;
  readonly aircraftClass?: AircraftClassId;
  /** Countries of the stops, in flying order. */
  readonly stopCountries: readonly string[];
  readonly stagesDone: number;
}

export interface TourListing {
  readonly tours: TourSummary[];
  readonly problems: { readonly file: string; readonly message: string }[];
}

export interface ImportWarning {
  readonly code: string;
  readonly ident?: string;
  readonly file?: string;
  readonly nm?: number;
}

/** A whole grand tour read from its package (TourApi.importGrandTourPackage). */
export interface ImportGrandTourResult {
  readonly view: GrandTourView;
  readonly action: ImportResult['action'];
  readonly stages: readonly { readonly number: number; readonly result: ImportResult }[];
}

export interface ImportResult {
  readonly tour: Tour;
  readonly action: 'created' | 'replaced' | 'copied';
  readonly warnings: ImportWarning[];
}

export interface TourChanges {
  readonly name?: string;
  readonly description?: string;
  readonly tags?: string[];
  readonly favorite?: boolean;
  /** Who made the tour; empty or null: nobody named. */
  readonly authorName?: string | null;
  readonly plannedAt?: string;
  /** The tour rules, whole. */
  readonly rules?: TourRules;
  /** A tour made by a series, looked over by its author. */
  readonly reviewed?: true;
  /** The aircraft class the tour is flown in. */
  readonly aircraftClass?: AircraftClassId;
  /** 'littleNavmap': take the aircraft Little Navmap has open; null: stop checking runways. */
  readonly aircraftPerformance?: AircraftPerformanceChoice;
  /** Rules and waypoints of single legs. */
  readonly legs?: readonly {
    readonly index: number;
    readonly rules?: LegRules | null;
    readonly waypoints?: readonly TourWaypoint[];
    /** The leg briefing, Markdown by language code, whole. */
    readonly booklet?: Readonly<Record<string, string>> | null;
  }[];
  /** Who made the cover image, and its licence. */
  readonly coverCredit?: string;
  /** The tour briefings by language code, whole. */
  readonly briefings?: Readonly<Record<string, TourBriefing>>;
  /** The scenery the tour recommends or requires, whole. */
  readonly scenery?: readonly TourScenery[];
}

export const api = {
  health: async (): Promise<HealthResponse> =>
    (await expectOk(await fetch(ApiPath.health))).json() as Promise<HealthResponse>,

  locales: async (): Promise<LocalesResponse> =>
    (await expectOk(await fetch(ApiPath.i18nLocales))).json() as Promise<LocalesResponse>,

  /** Opens another site's page in the user's default browser. */
  openLink: async (url: string): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.openLink, {
        method: 'POST',
        headers: writeHeaders(),
        body: JSON.stringify({ url }),
      }),
    );
  },

  setUiLanguage: async (language: string): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.settingsUiLanguage, {
        method: 'PUT',
        headers: writeHeaders(),
        body: JSON.stringify({ language }),
      }),
    );
  },

  reloadTranslations: async (): Promise<void> => {
    await expectOk(await fetch(ApiPath.i18nReload, { method: 'POST', headers: writeHeaders() }));
  },

  airportDatabase: async (): Promise<AirportDatabaseStatus> =>
    (await expectOk(await fetch(ApiPath.airportDatabase))).json() as Promise<AirportDatabaseStatus>,

  /** Starts a refresh; progress arrives as `airport-database` events. */
  refreshAirportDatabase: async (): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.airportDatabaseRefresh, {
        method: 'POST',
        headers: writeHeaders(),
        body: '{}',
      }),
    );
  },

  /** Downloads a new OurAirports snapshot, then refreshes; progress arrives as events. */
  updateOurAirports: async (): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.ourAirportsUpdate, {
        method: 'POST',
        headers: writeHeaders(),
        body: '{}',
      }),
    );
  },

  /** Every airport that passes the filters, for the map. */
  airportMap: async (
    filters: AirportSearchFilters,
    signal?: AbortSignal,
  ): Promise<AirportMapPoint[]> => {
    const init: RequestInit = signal === undefined ? {} : { signal };
    return (await expectOk(await fetch(airportMapUrl(filters), init))).json() as Promise<
      AirportMapPoint[]
    >;
  },

  /** One airport with its details, or undefined when there is none. */
  airport: async (ident: string): Promise<AirportDetail | undefined> => {
    const response = await fetch(airportPath(ident));
    if (response.status === HttpNotFound) return undefined;
    return (await expectOk(response)).json() as Promise<AirportDetail>;
  },

  /** A country's or region's outline; undefined when the application has none. */
  areaOutline: async (code: string): Promise<AreaOutline | undefined> => {
    const response = await fetch(areaOutlinePath(code));
    if (response.status === HttpNotFound) return undefined;
    return (await expectOk(response)).json() as Promise<AreaOutline>;
  },

  /** What Wikipedia says about an airport and the place it serves. */
  airportAbout: async (ident: string, language: string): Promise<AirportAbout> => {
    const response = await fetch(`${airportAboutPath(ident)}?${new URLSearchParams({ language })}`);
    if (response.status === HttpNotFound) return { airport: null, place: null };
    return (await expectOk(response)).json() as Promise<AirportAbout>;
  },

  /** The latest real-world METARs of the airports, or of the stations nearest to them. */
  metars: async (idents: readonly string[]): Promise<MetarReports> =>
    (
      await expectOk(
        await fetch(`${ApiPath.metar}?${new URLSearchParams({ idents: idents.join(',') })}`),
      )
    ).json() as Promise<MetarReports>,

  /** Sights along a leg (Wikidata), in the language where Wikidata has it; null: an airport is unknown. */
  legSights: async (from: string, to: string, language: string): Promise<Sight[] | null> => {
    const response = await fetch(
      `${ApiPath.legSights}?${new URLSearchParams({ from, to, language })}`,
    );
    if (response.status === HttpNotFound) return null;
    return (await expectOk(response)).json() as Promise<Sight[]>;
  },

  /** How many sights a leg shows. */
  sightDensity: async (): Promise<SightDensity> =>
    (
      (await (await expectOk(await fetch(ApiPath.settingsSightDensity))).json()) as {
        density: SightDensity;
      }
    ).density,

  setSightDensity: async (density: SightDensity): Promise<SightDensity> =>
    (
      (await (
        await expectOk(
          await fetch(ApiPath.settingsSightDensity, {
            method: 'PUT',
            headers: writeHeaders(),
            body: JSON.stringify({ density }),
          }),
        )
      ).json()) as { density: SightDensity }
    ).density,

  /** The ground under a leg (Open-Meteo); null: an airport is unknown or the leg too long. */
  legTerrain: async (
    from: string,
    to: string,
    via: readonly GeoPoint[] = [],
  ): Promise<RouteStrip | null> => {
    const way = via
      .map(
        ({ latitude, longitude }) =>
          `${latitude.toFixed(ViaDecimals)},${longitude.toFixed(ViaDecimals)}`,
      )
      .join(';');
    const query = new URLSearchParams({ from, to, ...(way === '' ? {} : { via: way }) });
    const response = await fetch(`${ApiPath.legTerrain}?${query}`);
    if (response.status === HttpNotFound) return null;
    return (await expectOk(response)).json() as Promise<RouteStrip | null>;
  },

  /** VFR reporting points of a leg (openAIP, with the user's key); null: an airport is unknown. */
  legReportingPoints: async (from: string, to: string): Promise<LegReportingPoints | null> => {
    const response = await fetch(
      `${ApiPath.legReportingPoints}?${new URLSearchParams({ from, to })}`,
    );
    if (response.status === HttpNotFound) return null;
    return (await expectOk(response)).json() as Promise<LegReportingPoints>;
  },
  legAirspaces: async (from: string, to: string): Promise<LegAirspaces | null> => {
    const response = await fetch(`${ApiPath.legAirspaces}?${new URLSearchParams({ from, to })}`);
    if (response.status === HttpNotFound) return null;
    return (await expectOk(response)).json() as Promise<LegAirspaces>;
  },

  /** The user's score weights ({} is balanced). */
  scoreWeights: async (): Promise<ScoreWeightSettings> =>
    (
      await expectOk(await fetch(ApiPath.settingsScoreWeights))
    ).json() as Promise<ScoreWeightSettings>,

  setScoreWeights: async (weights: ScoreWeights): Promise<ScoreWeightSettings> =>
    (
      await expectOk(
        await fetch(ApiPath.settingsScoreWeights, {
          method: 'PUT',
          headers: writeHeaders(),
          body: JSON.stringify({ weights }),
        }),
      )
    ).json() as Promise<ScoreWeightSettings>,

  /** Where the logbook and the aircraft profiles are read from. */
  pathSettings: (): Promise<PathSettings> => send('GET', ApiPath.settingsPaths),

  /** The Windows dialog, shown by the app; null: closed without a pick. */
  pickPath: (request: {
    kind: 'file' | 'folder';
    title: string;
    initial: string | null;
    filter?: string;
  }): Promise<{ path: string | null }> => send('POST', ApiPath.settingsPickPath, request),

  setPaths: (paths: {
    logbook: string | null;
    aircraftProfiles: string | null;
    /** Absent: unchanged. */
    xplane?: string | null;
  }): Promise<PathSettings> => send('PUT', ApiPath.settingsPaths, paths),

  /** Folders of downloaded, not installed scenery, as last read. */
  sceneryFolders: (): Promise<SceneryFoldersStatus> => send('GET', ApiPath.sceneryFolders),
  addSceneryFolder: (path: string): Promise<SceneryFoldersStatus> =>
    send('POST', ApiPath.sceneryFolders, { path }),
  removeSceneryFolder: (path: string): Promise<SceneryFoldersStatus> =>
    send('POST', ApiPath.sceneryFoldersRemove, { path }),
  scanSceneryFolder: (path: string): Promise<SceneryFoldersStatus> =>
    send('POST', ApiPath.sceneryFoldersScan, { path }),
  /** Of these airports, the scenery to install before flying there. */
  sceneryToInstall: async (idents: readonly string[]): Promise<SceneryToInstall[]> => {
    const batches: Promise<SceneryToInstall[]>[] = [];
    for (let at = 0; at < idents.length; at += ToInstallBatch) {
      const query = new URLSearchParams({
        idents: idents.slice(at, at + ToInstallBatch).join(','),
      });
      batches.push(send('GET', `${ApiPath.sceneryToInstall}?${query.toString()}`));
    }
    return (await Promise.all(batches)).flat();
  },

  /** Which outside sources are set up. */
  sourceSettings: async (): Promise<SourceSettings> =>
    (await expectOk(await fetch(ApiPath.settingsSources))).json() as Promise<SourceSettings>,

  /** Keeps the openAIP key on the server; null removes it. */
  setOpenAipKey: async (key: string | null): Promise<SourceSettings> =>
    (
      await expectOk(
        await fetch(ApiPath.settingsOpenAipKey, {
          method: 'PUT',
          headers: writeHeaders(),
          body: JSON.stringify({ key }),
        }),
      )
    ).json() as Promise<SourceSettings>,

  /** The airports' TAFs for the weather check (null: none near). */
  tafs: async (idents: readonly string[]): Promise<TafReports> =>
    (
      await expectOk(
        await fetch(`${ApiPath.taf}?${new URLSearchParams({ idents: idents.join(',') })}`),
      )
    ).json() as Promise<TafReports>,

  /** The second-screen companion. */
  companion: async (): Promise<CompanionStatus> =>
    (await expectOk(await fetch(ApiPath.companion))).json() as Promise<CompanionStatus>,

  setCompanionEnabled: async (enabled: boolean): Promise<CompanionStatus> =>
    (
      await expectOk(
        await fetch(ApiPath.companion, {
          method: 'PUT',
          headers: writeHeaders(),
          body: JSON.stringify({ enabled }),
        }),
      )
    ).json() as Promise<CompanionStatus>,

  newCompanionCode: async (): Promise<CompanionStatus> =>
    (
      await expectOk(
        await fetch(ApiPath.companionCode, { method: 'POST', headers: writeHeaders() }),
      )
    ).json() as Promise<CompanionStatus>,

  forgetCompanionDevices: async (): Promise<CompanionStatus> =>
    (
      await expectOk(
        await fetch(ApiPath.companionForget, { method: 'POST', headers: writeHeaders() }),
      )
    ).json() as Promise<CompanionStatus>,

  countries: async (): Promise<CountrySummary[]> =>
    (await expectOk(await fetch(ApiPath.countries))).json() as Promise<CountrySummary[]>,

  searchAirports: async (
    query: string,
    filters: AirportSearchFilters,
    signal?: AbortSignal,
    limit?: number,
  ): Promise<AirportSummary[]> => {
    const url = airportSearchUrl(query, filters, limit);
    const init: RequestInit = signal === undefined ? {} : { signal };
    return (await expectOk(await fetch(url, init))).json() as Promise<AirportSummary[]>;
  },

  /** Route candidates for the request; the seed may be text, or left out for a new one. */
  generateRoutes: async (request: GeneratorRequestInput): Promise<GeneratorResult> =>
    (
      await expectOk(
        await fetch(ApiPath.generatorCandidates, {
          method: 'POST',
          headers: writeHeaders(),
          body: JSON.stringify(request),
        }),
      )
    ).json() as Promise<GeneratorResult>,

  /** Surprise Me: routes of a drawn request, which the result carries. */
  surprise: async (request: {
    readonly aircraftClass: string;
    readonly departure?: string;
    readonly countries?: readonly string[];
    readonly avoidHubs?: boolean;
    readonly allowClosed?: boolean;
    readonly allowMilitary?: boolean;
    readonly clearCustoms?: boolean;
    readonly folderScenery?: FolderScenery;
    readonly avoided?: readonly string[];
    readonly preferred?: readonly string[];
    readonly seed?: number | string;
    readonly plannedAt?: string;
  }): Promise<GeneratorResult> => send('POST', ApiPath.generatorSurprise, request),

  /** Places to eat near fields, from OpenStreetMap; asked only when the pilot presses the button. */
  fieldFood: async (
    idents: readonly string[],
    language: string,
  ): Promise<{ readonly fields: readonly FieldFood[] }> =>
    send('POST', ApiPath.fieldFood, { idents, language }),

  /** The $100 hamburger: out to a nearby field and back, a field per candidate. */
  hamburger: async (request: {
    readonly departure: string;
    readonly aircraftClass: string;
    readonly allowClosed?: boolean;
    readonly allowMilitary?: boolean;
    readonly folderScenery?: FolderScenery;
    readonly avoided?: readonly string[];
    readonly preferred?: readonly string[];
    readonly seed?: number | string;
    readonly plannedAt?: string;
  }): Promise<GeneratorResult> => send('POST', ApiPath.generatorHamburger, request),

  listTours: async (query: string, favorite: boolean): Promise<TourListing> => {
    const params = new URLSearchParams();
    if (query.trim() !== '') params.set('query', query.trim());
    if (favorite) params.set('favorite', 'true');
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return (
      await expectOk(await fetch(`${ApiPath.tours}${suffix}`))
    ).json() as Promise<TourListing>;
  },

  tour: async (id: string): Promise<Tour> =>
    ((await (await expectOk(await fetch(tourPath(id)))).json()) as { tour: Tour }).tour,

  saveTour: async (
    name: string,
    request: GeneratorRequest,
    rank: number,
    description?: string,
  ): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', ApiPath.tours, { name, request, rank, description })).tour,

  /**
   * A route joined from pieces of candidates, built and scored by the server
   * in the context of `request`; pieces with a `run` come from `otherRequests`.
   */
  composeHybrid: async (
    request: GeneratorRequest,
    sections: readonly HybridSection[],
    otherRequests: readonly GeneratorRequest[] = [],
  ): Promise<HybridPreview> =>
    send<HybridPreview>('POST', ApiPath.generatorHybrid, {
      request,
      sections,
      ...(otherRequests.length === 0 ? {} : { otherRequests }),
    }),

  saveHybridTour: async (
    name: string,
    request: GeneratorRequest,
    sections: readonly HybridSection[],
    otherRequests: readonly GeneratorRequest[] = [],
    description?: string,
  ): Promise<Tour> =>
    (
      await send<{ tour: Tour }>('POST', ApiPath.tourHybrid, {
        name,
        request,
        sections,
        ...(otherRequests.length === 0 ? {} : { otherRequests }),
        description,
      })
    ).tour,

  updateTour: async (id: string, changes: TourChanges): Promise<Tour> =>
    (await send<{ tour: Tour }>('PATCH', tourPath(id), changes)).tour,

  /** What to fix or look at before the tour is shared. */
  checkTour: async (id: string): Promise<readonly CheckFinding[]> =>
    (await send<{ findings: readonly CheckFinding[] }>('GET', tourPath(id, ApiPath.tourCheck)))
      .findings,

  /** The edited tour, and how many flown legs' results the edit dropped. */
  editTour: async (
    id: string,
    edits: TourEdit[],
  ): Promise<{ tour: Tour; droppedResults: number }> =>
    send<{ tour: Tour; droppedResults: number }>('POST', tourPath(id, ApiPath.tourEdits), {
      edits,
    }),

  /** Looks up the tour's picture once; `again` asks for another photo. */
  findTourPicture: async (id: string, again = false): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', tourPath(id, ApiPath.tourPicture), { again })).tour,

  copyTour: async (id: string): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', tourPath(id, ApiPath.tourCopy), {})).tour,
  reverseTour: async (id: string, name: string): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', tourPath(id, ApiPath.tourReverse), { name })).tour,

  /** The catalogs the user follows. */
  catalogSettings: async (): Promise<CatalogSettings> => send('GET', ApiPath.settingsCatalogs),
  setCatalogUrls: async (urls: readonly string[]): Promise<CatalogSettings> =>
    send('PUT', ApiPath.settingsCatalogs, { urls }),
  /** Their tours; `refresh` reads every index again. */
  catalog: async (refresh = false): Promise<CatalogView[]> =>
    send('GET', `${ApiPath.catalog}?${new URLSearchParams({ refresh: String(refresh) })}`),
  /** A catalog tour read from its checked package, not imported. */
  catalogPreview: async (url: string, id: string): Promise<CatalogPreview> =>
    send('POST', ApiPath.catalogPreview, { url, id }),
  /** Downloads a tour (or its newer version) into the library. */
  installFromCatalog: async (url: string, id: string): Promise<{ id: string; version: string }> =>
    send('POST', ApiPath.catalogInstall, { url, id }),

  deleteTour: async (id: string): Promise<void> => {
    await send('DELETE', tourPath(id));
  },

  exportFms: async (id: string): Promise<ExportedPlans> =>
    send('POST', tourPath(id, ApiPath.tourFms)),

  /** IFR routes from X-Plane's navdata for every leg (section 22). */
  planIfrRoutes: async (id: string, byWind = false): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', tourPath(id, ApiPath.tourIfr), byWind ? { byWind } : {}))
      .tour,
  /** The legs planned direct again. */
  clearIfrRoutes: async (id: string): Promise<Tour> =>
    (await send<{ tour: Tour }>('DELETE', tourPath(id, ApiPath.tourIfr))).tour,

  /** One Little Navmap plan per leg into Little Navmap's plan folder. */
  exportLnmpln: async (id: string): Promise<ExportedPlans> =>
    send('POST', tourPath(id, ApiPath.tourLnmpln)),

  /** A leg's (0-based) IVAO flight plan link: alternates and place names filled by the server. */
  ivaoFlightPlan: async (id: string, leg: number): Promise<{ link: string }> =>
    send(
      'GET',
      ApiPath.tourLegIvao.replace(':id', encodeURIComponent(id)).replace(':leg', String(leg)),
    ),

  /** Writes one leg's (0-based) Little Navmap plan and opens it there. */
  openLegInLittleNavmap: async (id: string, leg: number): Promise<{ file: string }> =>
    send(
      'POST',
      ApiPath.tourLegLittleNavmap
        .replace(':id', encodeURIComponent(id))
        .replace(':leg', String(leg)),
    ),

  /** A new tour from Little Navmap plans, one leg each, in flying order. */
  importLnmpln: async (input: {
    readonly plans: readonly { readonly name: string; readonly text: string }[];
    readonly aircraftClass: string;
    readonly name?: string;
  }): Promise<{ tour: Tour; warnings: ImportWarning[] }> =>
    send('POST', ApiPath.tourImportLnmpln, input),

  /** What the tours of a folder of plans would be; nothing is saved. */
  previewPlanFolder: async (
    source: PlanFolderSource & { readonly splitAtAirports: boolean },
  ): Promise<PlanFolderPreview> => send('POST', ApiPath.planFolderPreview, source),

  /** Makes (or updates) the tours of a folder of plans. */
  importPlanFolder: async (
    source: PlanFolderSource & {
      readonly splitAtAirports: boolean;
      readonly tours: readonly PlanFolderChoice[];
    },
  ): Promise<PlanFolderImported> => send('POST', ApiPath.planFolderImport, source),

  // Grand tours (plan, section 3.10).
  grandTourPreview: async (request: GrandTourRequestBody): Promise<GrandTourPreview> =>
    send('POST', ApiPath.grandTourPreview, request),
  createGrandTour: async (
    request: GrandTourRequestBody & { readonly name?: string },
  ): Promise<GrandTourView> => send('POST', ApiPath.grandTours, request),
  grandTours: async (): Promise<{ grandTours: GrandTourSummary[] }> =>
    send('GET', ApiPath.grandTours),
  grandTour: async (id: string): Promise<GrandTourView> =>
    send('GET', ApiPath.grandTour.replace(':id', encodeURIComponent(id))),
  replanGrandTour: async (id: string): Promise<GrandTourView> =>
    send('POST', ApiPath.grandTourReplan.replace(':id', encodeURIComponent(id)), {}),
  removeGrandTour: async (id: string): Promise<unknown> =>
    send('DELETE', ApiPath.grandTour.replace(':id', encodeURIComponent(id))),

  // Events (plan, section 3.9).
  eventCatalog: async (): Promise<{ events: CatalogEvent[] }> => send('GET', ApiPath.eventCatalog),
  addEvent: async (event: OwnEventBody): Promise<CatalogEvent> =>
    send('POST', ApiPath.eventCatalog, event),
  removeEvent: async (id: string): Promise<unknown> =>
    send('DELETE', ApiPath.eventCatalogOne.replace(':id', encodeURIComponent(id))),

  /** A fly-in group: one event tour from each base. */
  planFlyIn: async (
    bases: readonly string[],
    request: GeneratorRequestInput,
  ): Promise<{
    tag: string;
    tours: { base: string; tourId: string; name: string }[];
    failed: { base: string; reason: string }[];
  }> => send('POST', ApiPath.flyIn, { bases, request }),

  // Airline routes (plan, section 22.1).
  airlines: async (
    query: string,
    mode: AirlineSourceMode = 'current',
    filter: {
      readonly country?: string;
      readonly base?: string;
      /** Only airlines with routes in the data. */
      readonly withRoutes?: boolean;
      /** Sort the whole list by this column. */
      readonly sort?: AirlineSort;
      readonly descending?: boolean;
      /** The alphabet that sorts, and the language that names countries. */
      readonly language?: string;
      /** How many airlines at most. */
      readonly limit?: number;
      /** One list of all sources; `source` keeps those one source has. */
      readonly merged?: boolean;
      readonly source?: AirlineSourceMode | '';
    } = {},
  ): Promise<AirlineSearch> =>
    send(
      'GET',
      `${ApiPath.airlines}?${new URLSearchParams({
        query,
        historic: String(mode === 'historic'),
        schedules: String(mode === 'schedules'),
        country: filter.country ?? '',
        base: filter.base ?? '',
        withRoutes: String(filter.withRoutes ?? false),
        sort: filter.sort ?? '',
        descending: String(filter.descending ?? false),
        language: filter.language ?? 'en',
        ...(filter.limit === undefined ? {} : { limit: String(filter.limit) }),
        merged: String(filter.merged ?? false),
        source: filter.source ?? '',
      }).toString()}`,
    ),
  refreshAirlines: async (historic = false): Promise<AirlineSearch> =>
    send('POST', ApiPath.airlinesRefresh, { historic }),
  /** Reads the pilot's Random Flight Database file (archive or database) as schedules. */
  importSchedules: async (file: string): Promise<AirlineSearch> =>
    send('POST', ApiPath.airlineSchedules, { file }),
  airlineNetwork: async (request: {
    code: string;
    /** Absent: each route with the aircraft the airline would fly it with. */
    aircraftClass?: AircraftClassId;
    hubsOnly: boolean;
    refresh?: boolean;
    historic?: boolean;
    schedules?: boolean;
    sources?: AirlineSources;
    with2014?: boolean;
  }): Promise<AirlineNetwork> => send('POST', ApiPath.airlineNetwork, request),
  airlineTourPreview: async (request: AirlineTourBody): Promise<AirlineTourPreview> =>
    send('POST', ApiPath.airlineTourPreview, request),
  createAirlineTour: async (request: AirlineTourBody): Promise<GrandTourView> =>
    send('POST', ApiPath.airlineTour, request),

  // Tour series (plan, section 13).
  previewSeries: async (template: SeriesTemplateBody, count: number): Promise<SeriesPreview> =>
    send('POST', ApiPath.seriesPreview, { ...template, count }),
  createSeries: async (
    template: SeriesTemplate,
    count: number,
    indexes: readonly number[],
  ): Promise<SeriesView> => send('POST', ApiPath.series, { template, count, indexes }),
  seriesList: async (): Promise<{ series: SeriesSummary[] }> => send('GET', ApiPath.series),
  series: async (id: string): Promise<SeriesView> =>
    send('GET', ApiPath.seriesOne.replace(':id', encodeURIComponent(id))),
  moreSeries: async (id: string, count: number): Promise<SeriesPreview> =>
    send('POST', ApiPath.seriesMore.replace(':id', encodeURIComponent(id)), { count }),
  addToSeries: async (id: string, count: number, indexes: readonly number[]): Promise<SeriesView> =>
    send('POST', ApiPath.seriesAdd.replace(':id', encodeURIComponent(id)), { count, indexes }),
  applySeriesRules: async (id: string, tourId: string, leg?: number): Promise<SeriesView> =>
    send(
      'POST',
      ApiPath.seriesRules.replace(':id', encodeURIComponent(id)),
      leg === undefined ? { tourId } : { tourId, leg },
    ),
  /** The whole series for a catalog: its packages and the pull request text. */
  seriesPackageUrl: (id: string): string =>
    ApiPath.seriesPackage.replace(':id', encodeURIComponent(id)),
  removeSeries: async (id: string): Promise<unknown> =>
    send('DELETE', ApiPath.seriesOne.replace(':id', encodeURIComponent(id))),

  /** Address of the tour's printable booklet page. */
  bookletUrl: (id: string, language: string): string => bookletPagePath(id, language),
  grandBookletUrl: (id: string, language: string): string => grandBookletPagePath(id, language),
  certificateUrl: (id: string, version: string, language: string): string =>
    certificatePagePath(id, version, language),
  badgeCertificateUrl: (id: string, language: string): string =>
    badgeCertificatePagePath(id, language),

  /** The tour's booklet printed to PDF by the server (takes a few seconds). */
  bookletPdf: async (id: string, language: string): Promise<Blob> =>
    (
      await expectOk(
        await fetch(tourPath(id, ApiPath.tourBooklet), {
          method: 'POST',
          headers: writeHeaders(),
          body: JSON.stringify({ language }),
        }),
      )
    ).blob(),

  /** Address of the tour's `.xtour` package (a plain download). */
  packageUrl: (id: string): string => tourPath(id, ApiPath.tourPackage),

  /** Sets the author's cover image; the server tells its type from the bytes. */
  setCover: async (id: string, file: Blob): Promise<Tour> =>
    (
      (await (
        await expectOk(
          await fetch(tourPath(id, ApiPath.tourCover), {
            method: 'PUT',
            headers: { ...writeHeaders(), 'content-type': 'application/octet-stream' },
            body: file,
          }),
        )
      ).json()) as { tour: Tour }
    ).tour,

  removeCover: async (id: string): Promise<Tour> =>
    (await send<{ tour: Tour }>('DELETE', tourPath(id, ApiPath.tourCover))).tour,

  /** Address of the whole grand tour's `.xtour` package (a plain download). */
  grandTourPackageUrl: (id: string): string =>
    ApiPath.grandTourPackage.replace(':id', encodeURIComponent(id)),

  importGrandTour: async (file: File): Promise<ImportGrandTourResult> =>
    (
      await expectOk(
        await fetch(ApiPath.grandTourImport, {
          method: 'POST',
          headers: { ...writeHeaders(), 'content-type': 'application/octet-stream' },
          body: file,
        }),
      )
    ).json() as Promise<ImportGrandTourResult>,

  importPackage: async (file: File): Promise<ImportResult> =>
    (
      await expectOk(
        await fetch(ApiPath.tourImport, {
          method: 'POST',
          headers: { ...writeHeaders(), 'content-type': 'application/octet-stream' },
          body: file,
        }),
      )
    ).json() as Promise<ImportResult>,

  xplaneStatus: async (): Promise<XPlaneLinkStatus> =>
    (await expectOk(await fetch(ApiPath.xplaneStatus))).json() as Promise<XPlaneLinkStatus>,

  /** Installs or updates the X-Plane plugin; ask the user first. */
  installPlugin: async (): Promise<XPlaneLinkStatus> =>
    send('POST', ApiPath.xplanePluginInstall, { confirm: true }),

  findAirportsInXPlane: async (idents: readonly string[]): Promise<FindAirportsResponse> =>
    send('POST', ApiPath.xplaneFindAirports, { idents }),

  /** Loads one leg (0-based) into the aircraft's FMS/GPS. */
  loadLeg: async (tourId: string, leg: number): Promise<LoadLegResponse> =>
    send('POST', ApiPath.xplaneLoadLeg, { tourId, leg }),

  /** Where a leg's flight can start (M8). */
  legStarts: async (tourId: string, leg: number): Promise<LegStartsResponse> =>
    send('POST', ApiPath.xplaneLegStarts, { tourId, leg }),

  /** Starts a new flight in X-Plane at the leg's departure. */
  flyLeg: async (request: FlyLegRequest): Promise<FlyLegResponse> =>
    send('POST', ApiPath.xplaneFlyLeg, request),

  recorder: async (): Promise<RecorderStatus> =>
    (await expectOk(await fetch(ApiPath.recorder))).json() as Promise<RecorderStatus>,

  setRecording: async (enabled: boolean): Promise<RecorderStatus> =>
    send('PUT', ApiPath.recorder, { enabled }),

  /** The tour being flown; null: none. `testFly`: the author's test, apart from the progress. */
  setActiveTour: async (tourId: string | null, testFly = false): Promise<RecorderStatus> =>
    send('PUT', ApiPath.recorderActiveTour, { tourId, testFly }),

  /** Forgets the author's test results of a tour. */
  clearTestFlight: async (tourId: string): Promise<Tour> =>
    (await send<{ tour: Tour }>('DELETE', tourPath(tourId, ApiPath.tourTestFlight))).tour,

  flights: async (): Promise<FlightSummary[]> =>
    (await expectOk(await fetch(ApiPath.flights))).json() as Promise<FlightSummary[]>,

  flight: async (id: string): Promise<FlightRecord> =>
    (await expectOk(await fetch(flightPath(id)))).json() as Promise<FlightRecord>,

  /** Visited airports and the last landing (X-Plane's logbook and the recorder). */
  /** The tours of the library the profile's aircraft cannot fly all of, with the airports. */
  toursForAircraft: async (profileId: string): Promise<ToursForAircraft> =>
    send('GET', ApiPath.aircraftProfileTourFit.replace(':id', encodeURIComponent(profileId))),

  cyclingEditions: async (): Promise<CyclingEditionSummary[]> =>
    (
      (await (await expectOk(await fetch(ApiPath.cyclingEditions))).json()) as {
        editions: CyclingEditionSummary[];
      }
    ).editions,
  previewCyclingTour: async (request: CyclingTourRequest): Promise<CyclingTourPreview> =>
    send<CyclingTourPreview>('POST', ApiPath.cyclingPreview, request),
  createCyclingTour: async (request: CyclingTourRequest): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', ApiPath.cyclingTours, request)).tour,
  /** One tour per race week, kept as a grand tour: its id. */
  createCyclingWeeks: async (request: CyclingTourRequest): Promise<string> =>
    (await send<{ grandTour: { id: string } }>('POST', ApiPath.cyclingWeeks, request)).grandTour.id,
  /** The pilot's tour awards, newest first. */
  awards: async (): Promise<TourAward[]> =>
    (
      (await (await expectOk(await fetch(ApiPath.awards))).json()) as {
        awards: TourAward[];
      }
    ).awards,
  /** The pilot's badges and the levels not told yet. */
  badges: (): Promise<BadgesResponse> => send('GET', ApiPath.badges),
  /** These badge levels ("grass-roots:2") have been shown to the pilot. */
  badgesSeen: (keys: readonly string[]): Promise<{ seen: number }> =>
    send('POST', ApiPath.badgesSeen, { keys }),
  pilotStatistics: async (): Promise<PilotStatisticsResponse> =>
    (
      await expectOk(await fetch(ApiPath.pilotStatistics))
    ).json() as Promise<PilotStatisticsResponse>,

  /** The pilot's aircraft performance profiles, each with what a ferry plan still needs. */
  aircraftProfiles: (): Promise<{
    profiles: (AircraftProfile & { missing: RequiredPerformance[] })[];
    unreadable: number;
  }> => send('GET', ApiPath.aircraftProfiles),
  saveAircraftProfile: (request: {
    id?: string;
    profile: AircraftPerformance;
  }): Promise<AircraftProfile> => send('POST', ApiPath.aircraftProfiles, request),
  importLnmPerf: (request: { fileName: string; text: string }): Promise<AircraftProfile> =>
    send('POST', ApiPath.aircraftProfileImport, request),
  removeAircraftProfile: (id: string): Promise<unknown> =>
    send('DELETE', ApiPath.aircraftProfile.replace(':id', encodeURIComponent(id))),

  /** The pilot's timetables, newest first, then those that come with the app. */
  timetables: async (): Promise<readonly TimetableSummary[]> =>
    (await send<{ timetables: TimetableSummary[] }>('GET', ApiPath.timetables)).timetables,
  timetable: (id: string): Promise<Timetable> =>
    send('GET', ApiPath.timetable.replace(':id', encodeURIComponent(id))),
  /** Checks the lines against the airports; saves them with `save`. */
  checkTimetable: (draft: TimetableDraft, save: boolean): Promise<TimetableCheck> =>
    send('POST', ApiPath.timetables, { ...draft, save }),

  /** A ferry flight plan with its briefing (nothing saved). */
  planFerry: (request: FerryRequest): Promise<FerryPlanView> =>
    send('POST', ApiPath.ferryPlan, request),
  /** Plans the ferry again and saves it as a one-way tour. */
  saveFerry: async (request: FerryRequest & { name?: string }): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', ApiPath.ferrySave, request)).tour,

  /** X-Plane's logbook lines, newest first. */
  pilotLogbook: (): Promise<{ entries: LogbookEntry[] }> => send('GET', ApiPath.pilotLogbook),

  pilotHistory: async (): Promise<PilotHistory> =>
    (await expectOk(await fetch(ApiPath.pilotHistory))).json() as Promise<PilotHistory>,

  /** Marks a leg (0-based) as flown without a recording. */
  selfReportLeg: async (tourId: string, leg: number): Promise<Tour> =>
    (await send<{ tour: Tour }>('POST', selfReportPath(tourId, leg), {})).tour,

  events: (): EventSource => new EventSource(ApiPath.events),
};

/** A catalog tour as its package has it (CatalogService.preview). */
export interface CatalogPreview {
  readonly tour: Tour;
  /** The author's cover image as a `data:` address, with its credit. */
  readonly cover: { readonly url: string; readonly credit: string } | null;
}

/** The address of a tour's cover image; the version makes a new image a new address. */
export const coverUrl = (id: string, version: string): string =>
  `${tourPath(id, ApiPath.tourCover)}?v=${encodeURIComponent(version)}`;

/** A cycling race edition the server knows (section 22). */
export interface CyclingEditionSummary {
  readonly id: string;
  readonly race: string;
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
  readonly sources: readonly {
    readonly name: string;
    readonly url: string;
    readonly checkedOn: string;
  }[];
}

export interface CyclingTourRequest {
  readonly edition: string;
  readonly aircraftClass: string;
  readonly stages?: readonly number[];
  /** A one-day race: land at the fields along the course. */
  readonly landings?: boolean;
  readonly name?: string;
}

interface CyclingPlace {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface CyclingTourPreview {
  readonly edition: string;
  readonly legs: readonly {
    readonly from: CyclingPlace;
    readonly to: CyclingPlace;
    readonly stage: number | null;
    readonly title: string | null;
    readonly climbs: readonly {
      readonly name: string;
      readonly latitude: number;
      readonly longitude: number;
    }[];
    readonly distanceNm: number;
  }[];
  readonly skipped: readonly { readonly stage: number; readonly town: string }[];
  readonly circuits: readonly number[];
  readonly highPasses: readonly {
    readonly stage: number;
    readonly name: string;
    readonly elevationFeet: number;
    readonly crossFeet: number;
    readonly ceilingFeet: number;
  }[];
}
