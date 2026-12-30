/**
 * The HTTP surface of the local server: the UI page, the JSON API and the
 * event stream. Route handlers stay thin; they validate input with Zod and
 * delegate to the services passed in, so the same services can later be
 * reached from the CLI and the MCP server (plan, section 15).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import Fastify, { LogController, type FastifyInstance, type RawServerDefault } from 'fastify';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import {
  AllI18nNamespaces,
  ApiPath,
  customsCoverage,
  Application,
  ServerEvent,
  type WorldToursProgress,
  SourceLocale,
  type AirportAbout,
  type AreaOutline,
  type GeneratorResult,
  type HealthResponse,
  type I18nNamespace,
  type LocalesResponse,
  type LegReportingPoints,
  type LegAirspaces,
  type MetarReports,
  type TafReports,
  type Sight,
  type GeoPoint,
  type FieldFood,
  SightDensity,
  type SightDensitySettings,
  type RouteStrip,
  type SourceSettings,
  type PathSettings,
  type CatalogSettings,
  type ScoreWeights,
  type ScoreWeightSettings,
  type XPlaneLinkStatus,
  airlineRouteProgress,
  type PilotStatisticsResponse,
  type Island,
} from '@xtour/core';
import {
  GenerateCandidatesInput,
  ScoreWeightsSchema,
  SurpriseInput,
  HamburgerInput,
  FieldFoodInput,
  TourApi,
  type AboutAirport,
  type MetarAirport,
  type ReportingLegEnd,
  type SightsLeg,
  type GrandTourLibrary,
  type SeriesLibrary,
  type EventLibrary,
  type AirlineData,
  type ScheduleData,
  type TourApiOptions,
  type TourLibrary,
  CatalogService,
  type CatalogCache,
  type FetchBytes,
  type AircraftProfileLibrary,
  type AwardLibrary,
  type BadgeStore,
  type TimetableLibrary,
  type TerrainLeg,
} from '@xtour/api';
import type { AirportDatabaseService } from '../airports/airport-database-service';
import type { SceneryFoldersService } from '../airports/scenery-folders-service';
import { registerSceneryFolderRoutes } from './scenery-folder-routes';
import type { Logger } from '../logging';
import type { LocaleStore } from '../i18n/locale-store';
import { HttpStatus, MillisecondsPerSecond } from '../server.constants';
import type { EventHub } from './event-hub';
import { AirportSearchQuery, searchFilters } from './airport-search-query';
import type { RequestGuard } from './request-guard';
import { registerTourRoutes } from './tour-routes';
import { registerCatalogRoutes } from './catalog-routes';
import { registerXPlaneRoutes } from './xplane-routes';
import { registerFlightRoutes } from './flight-routes';
import { registerCompanionRoutes } from './companion-routes';
import type { CompanionControl } from '../companion/companion-control';
import type { FlightService } from '../flight/flight-service';
import type { XPlaneService } from '../xplane/xplane-service';

/** The server as route modules receive it. */
export type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export interface HttpServerServices {
  readonly logger: Logger;
  readonly guard: RequestGuard;
  readonly events: EventHub;
  readonly locales: LocaleStore;
  readonly webRoot: string;
  readonly startedAt: number;
  /** How far adding the World VFR tours got, for a page that opens meanwhile. */
  readonly worldTours?: () => WorldToursProgress | undefined;
  readonly uiLanguage: () => string;
  /** Where an unreadable settings file was copied at this start; null: it was read. */
  readonly settingsBackup?: () => string | null;
  readonly setUiLanguage: (language: string) => Promise<void>;
  /** How many sights a leg shows; absent: always normal. */
  readonly sightDensity?: {
    readonly get: () => SightDensity;
    readonly set: (density: SightDensity) => Promise<void>;
  };
  /** Routes of the author's own builds only (src/personal.ts); absent: none. */
  readonly personalRoutes?: (app: HttpApp) => void;
  readonly openWindow: () => void;
  /** Opens a web page in the user's default browser; absent: the endpoint answers 503. */
  readonly openLink?: (url: string) => void;
  readonly xplaneStatus: () => XPlaneLinkStatus;
  /** Plugin install and simulator commands (M6); absent: those endpoints are not offered. */
  readonly xplane?: XPlaneService;
  /** Recorder, flights, active tour, self-reports (M7); absent: not offered. */
  readonly flights?: FlightService;
  readonly airports: Pick<
    AirportDatabaseService,
    | 'search'
    | 'mapPoints'
    | 'airport'
    | 'countries'
    | 'current'
    | 'refresh'
    | 'updateOurAirports'
    | 'generatorPool'
    | 'ourAirportsSnapshot'
    | 'sceneryToInstall'
  >;
  /** Folders of scenery not installed; absent: not offered. */
  readonly sceneryFolders?: SceneryFoldersService;
  /** Region names (OurAirports) for grand tours; absent: regions show their codes. */
  readonly regionName?: (code: string) => string | undefined;
  /** The tour library (M5); absent: the tour endpoints answer 503. */
  readonly tours?: TourLibrary;
  /** X-Plane's `Output/FMS plans` folder, when X-Plane is known. */
  readonly fmsFolder?: () => string | undefined;
  /** Little Navmap's plan folder, and opening a plan there. */
  readonly littleNavmapFolder?: TourApiOptions['littleNavmapFolder'];
  readonly littleNavmapPerformance?: TourApiOptions['littleNavmapPerformance'];
  /** Grand tours (plan, section 3.10); absent: not offered. */
  readonly grandTours?: GrandTourLibrary;
  /** Tour series (plan, section 13); absent: not offered. */
  readonly series?: SeriesLibrary;
  readonly ownEvents?: EventLibrary;
  /** The pilot's aircraft profiles (ferry flights); absent: not offered. */
  readonly aircraftProfiles?: AircraftProfileLibrary;
  readonly awards?: AwardLibrary;
  /** What the badges learned and told; absent: no badges. */
  readonly badges?: BadgeStore;
  /** Given the API once made: the companion asks it which badges a flight earned. */
  readonly onApi?: (api: TourApi) => void;
  /** Small islands for the badges (data/areas); absent: no island badges. */
  readonly islands?: () => Promise<readonly Island[]>;
  /** The pilot's timetables read from pictures; absent: not offered. */
  readonly timetables?: TimetableLibrary;
  /** The app's texts for a saved ferry tour's briefing. */
  readonly ferryText?: TourApiOptions['ferryText'];
  readonly airlineData?: AirlineData;
  readonly scheduleData?: ScheduleData;
  /** Told how far reading the schedules got. */
  readonly onScheduleProgress?: TourApiOptions['onScheduleProgress'];
  /** X-Plane's navdata for IFR routes (plan, section 22); absent: legs stay direct. */
  readonly navdata?: TourApiOptions['navdata'];
  readonly openPlan?: TourApiOptions['openPlan'];
  /** Online lookups (tour pictures); absent in tests and offline use. */
  readonly findPicture?: TourApiOptions['findPicture'];
  /** What Wikipedia says about an airport; absent: the endpoint answers 503. */
  readonly aboutAirport?: (airport: AboutAirport, language: string) => Promise<AirportAbout>;
  /** The tour booklet as a PDF; absent: the endpoint answers 503. */
  readonly printBooklet?: (tourId: string, language: string) => Promise<Buffer>;
  /** The shipped well-known sights, for routes that prefer them. */
  readonly sights?: TourApiOptions['sights'];
  /** The nearest settlement to a point (Wikidata): IVAO plans name VFR waypoints by it. */
  readonly nearestSettlement?: TourApiOptions['nearestSettlement'];
  /** Places to eat near a field (OpenStreetMap); absent: the endpoint answers 503. */
  readonly fieldFood?: (
    field: GeoPoint & { readonly ident: string },
    language: string,
  ) => Promise<FieldFood>;
  /** The latest METARs; absent: the endpoint answers 503. */
  readonly metars?: (airports: readonly MetarAirport[]) => Promise<MetarReports>;
  /** TAFs for the weather check; absent: the endpoint answers 503. */
  readonly tafs?: (airports: readonly MetarAirport[]) => Promise<TafReports>;
  /** Sights along a leg (Wikidata); absent: the endpoint answers 503. */
  readonly legSights?: (leg: SightsLeg, language: string) => Promise<Sight[]>;
  /** The ground under a leg (Open-Meteo); null: a leg too long for a strip. */
  readonly legTerrain?: (leg: TerrainLeg) => Promise<RouteStrip | null>;
  /** VFR reporting points of a leg (openAIP); absent: the endpoint answers 503. */
  readonly legReportingPoints?: (
    from: ReportingLegEnd,
    to: ReportingLegEnd,
  ) => Promise<LegReportingPoints>;
  readonly legAirspaces?: (from: ReportingLegEnd, to: ReportingLegEnd) => Promise<LegAirspaces>;
  /** A country's or region's outline (data/areas); absent: the endpoint answers 503. */
  readonly areaOutline?: (code: string) => Promise<AreaOutline | undefined>;
  /** The community catalogs the user follows; absent: not offered. */
  readonly catalogs?: {
    readonly settings: () => CatalogSettings;
    readonly setUrls: (urls: readonly string[]) => Promise<void>;
    readonly fetchBytes: FetchBytes;
    readonly cache: CatalogCache;
  };
  /** The user's score weights; absent: not offered (generation stays balanced). */
  readonly scoreWeights?: {
    readonly get: () => ScoreWeights;
    /** {} goes back to balanced. */
    readonly set: (weights: ScoreWeights) => Promise<void>;
  };
  /** The second-screen companion; absent: not offered. */
  readonly companion?: CompanionControl;
  /** Where the logbook and the aircraft profiles are read from; absent: not offered. */
  readonly paths?: {
    readonly settings: () => Promise<PathSettings>;
    readonly set: (paths: {
      readonly logbook: string | null;
      readonly aircraftProfiles: string | null;
      /** Absent: unchanged. */
      readonly xplane?: string | null;
    }) => Promise<void>;
    /** Whether the folder holds an X-Plane (its Resources/plugins). */
    readonly isXPlaneFolder: (folder: string) => Promise<boolean>;
    /** Shows the Windows dialog; null: closed without a pick. */
    readonly pick: (request: {
      readonly kind: 'file' | 'folder';
      readonly title: string;
      readonly initial: string | null;
      readonly filter?: string;
    }) => Promise<string | null>;
  };
  /** The user's keys of outside sources; absent: not offered. */
  readonly sources?: {
    readonly settings: () => SourceSettings;
    readonly setOpenAipKey: (key: string | null) => Promise<void>;
  };
}

/** Longest folder path the settings take (Windows allows 32767). */
const UiLanguageBody = z.object({ language: z.string().min(1) });
/** A long route makes a long IVAO link; Windows takes about 32,000 characters in all. */
const MaxLinkLength = 16_000;
/** Web pages only: no files, no other programs' schemes. */
const OpenLinkBody = z.object({
  url: z
    .url({ protocol: /^https?$/ })
    .max(MaxLinkLength)
    .transform((url) => new URL(url).href),
});
const SightDensityBody = z.object({ density: z.enum(SightDensity) });
const MaxQueryLength = 100;
const AirportParams = z.object({ ident: z.string().min(1).max(MaxQueryLength) });
const AboutQuery = z.object({ language: z.string().min(1).max(MaxQueryLength).optional() });
const BookletParams = z.object({ id: z.string().min(1).max(MaxQueryLength) });
const BookletBody = z.object({ language: z.string().min(1).max(MaxQueryLength) });
const MaxMetarAirports = 10;
/** A few candidates' airports at once. */
const MaxTafAirports = 100;
const MaxTafQueryLength = 1000;
const MetarQuery = z.object({
  idents: z
    .string()
    .min(1)
    .max(MaxQueryLength)
    .transform((value) => [...new Set(value.split(',').filter((ident) => ident !== ''))])
    .pipe(z.array(z.string()).min(1).max(MaxMetarAirports)),
});

const TafQuery = z.object({
  idents: z
    .string()
    .min(1)
    .max(MaxTafQueryLength)
    .transform((value) => [...new Set(value.split(',').filter((ident) => ident !== ''))])
    .pipe(z.array(z.string()).min(1).max(MaxTafAirports)),
});
const MaxViaPoints = 500;
/** Longest "-12.34567,-123.45678;". */
const MaxViaPointLength = 24;
const MaxLatitude = 90;
const MaxLongitude = 180;
const Decimal = /^-?\d+(\.\d+)?$/;
const Degrees = (max: number) =>
  z.string().regex(Decimal).transform(Number).pipe(z.number().min(-max).max(max));
/** A leg's points on the way: "55.1,-162.3;55.2,-162.1". */
const LegVia = z
  .string()
  .max(MaxViaPoints * MaxViaPointLength)
  .transform((text) => (text === '' ? [] : text.split(';').map((point) => point.split(','))))
  .pipe(
    z
      .array(
        z
          .tuple([Degrees(MaxLatitude), Degrees(MaxLongitude)])
          .transform(([latitude, longitude]) => ({ latitude, longitude })),
      )
      .max(MaxViaPoints),
  );
const LegQuery = z.object({
  from: z.string().min(1).max(MaxQueryLength),
  to: z.string().min(1).max(MaxQueryLength),
  language: z.string().min(1).max(MaxQueryLength).optional(),
  via: LegVia.optional(),
});
const MaxKeyLength = 200;
/** {} (every part balanced) or weights that leave at least one part on. */
const ScoreWeightsBody = z.object({
  weights: z.union([z.object({}).strict(), ScoreWeightsSchema]),
});
/** Longest path Windows takes. */
const MaxPathLength = 32_767;
const PathValue = z.string().trim().max(MaxPathLength).nullable();
const PathsBody = z.object({
  logbook: PathValue,
  aircraftProfiles: PathValue,
  xplane: PathValue.optional(),
});
const MaxDialogText = 200;
const PickPathBody = z.object({
  kind: z.enum(['file', 'folder']),
  title: z.string().trim().min(1).max(MaxDialogText),
  initial: PathValue,
  filter: z.string().max(MaxDialogText).optional(),
});
const OpenAipKeyBody = z.object({
  key: z
    .string()
    .trim()
    .max(MaxKeyLength)
    .regex(/^[!-~]*$/)
    .nullable(),
});
const RefreshBody = z.object({ force: z.boolean().optional() }).prefault({});
const I18nResourcesParams = z.object({
  locale: z.string().min(1),
  namespace: z.enum(AllI18nNamespaces as [I18nNamespace, ...I18nNamespace[]]),
});

export type HttpServer = Awaited<ReturnType<typeof createHttpServer>>;

export async function createHttpServer(services: HttpServerServices) {
  // The application API shared with the CLI and the MCP server (M4).
  const api = new TourApi({
    airports: services.airports,
    ...(services.tours === undefined ? {} : { tours: services.tours }),
    ...(services.fmsFolder === undefined ? {} : { fmsFolder: services.fmsFolder }),
    ...(services.findPicture === undefined ? {} : { findPicture: services.findPicture }),
    ...(services.littleNavmapFolder === undefined
      ? {}
      : { littleNavmapFolder: services.littleNavmapFolder }),
    ...(services.littleNavmapPerformance === undefined
      ? {}
      : { littleNavmapPerformance: services.littleNavmapPerformance }),
    ...(services.openPlan === undefined ? {} : { openPlan: services.openPlan }),
    ...(services.legTerrain === undefined ? {} : { legTerrain: services.legTerrain }),
    ...(services.grandTours === undefined ? {} : { grandTours: services.grandTours }),
    ...(services.series === undefined ? {} : { series: services.series }),
    ...(services.ownEvents === undefined ? {} : { ownEvents: services.ownEvents }),
    ...(services.awards === undefined ? {} : { awards: services.awards }),
    ...(services.aircraftProfiles === undefined
      ? {}
      : { aircraftProfiles: services.aircraftProfiles }),
    ...(services.timetables === undefined ? {} : { timetables: services.timetables }),
    ...(services.ferryText === undefined ? {} : { ferryText: services.ferryText }),
    ...(services.airlineData === undefined ? {} : { airlineData: services.airlineData }),
    ...(services.scheduleData === undefined ? {} : { scheduleData: services.scheduleData }),
    ...(services.onScheduleProgress === undefined
      ? {}
      : { onScheduleProgress: services.onScheduleProgress }),
    ...(services.navdata === undefined ? {} : { navdata: services.navdata }),
    ...(services.metars === undefined ? {} : { metars: services.metars }),
    ...(services.fieldFood === undefined ? {} : { fieldFood: services.fieldFood }),
    ...(services.nearestSettlement === undefined
      ? {}
      : { nearestSettlement: services.nearestSettlement }),
    ...(services.sights === undefined ? {} : { sights: services.sights }),
    ...(services.flights === undefined
      ? {}
      : {
          visited: async () => (await services.flights?.pilotHistory())?.visited ?? [],
          flown: async () => (await services.flights?.pilotHistory())?.flown ?? [],
          logbookEntries: async () => (await services.flights?.logbook())?.entries ?? [],
          flightHistory: async () =>
            services.flights === undefined
              ? { entries: [], flights: [], record: async () => undefined }
              : services.flights.history(),
        }),
    ...(services.badges === undefined ? {} : { badges: services.badges }),
    ...(services.islands === undefined ? {} : { islands: services.islands }),
    languages: () => services.locales.summaries().map((entry) => entry.locale),
    ...(services.scoreWeights === undefined ? {} : { scoreWeights: services.scoreWeights.get }),
    ...(services.regionName === undefined ? {} : { regionName: services.regionName }),
  });
  services.onApi?.(api);
  const app = Fastify({
    loggerInstance: services.logger,
    logController: new LogController({ disableRequestLogging: true }),
  });

  app.addHook('onRequest', async (request, reply) => {
    const verdict = services.guard.check({ method: request.method, headers: request.headers });
    if (!verdict.allowed) {
      services.logger.warn({ url: request.url, reason: verdict.reason }, 'request refused');
      return reply.code(verdict.status).send({ error: verdict.reason });
    }
    return undefined;
  });

  app.get(ApiPath.health, async (): Promise<HealthResponse> => ({
    application: Application.displayName,
    version: Application.version,
    uptimeSeconds: Math.floor((Date.now() - services.startedAt) / MillisecondsPerSecond),
    uiLanguage: services.uiLanguage(),
    settingsBackup: services.settingsBackup?.() ?? null,
  }));

  app.get(ApiPath.events, (request, reply) => {
    reply.hijack();
    services.events.attach(reply.raw);
    // startedAt tells a page that reconnects whether the application restarted
    // meanwhile, which makes its session token stale.
    services.events.send(reply.raw, ServerEvent.hello, {
      uiLanguage: services.uiLanguage(),
      startedAt: services.startedAt,
    });
    const worldTours = services.worldTours?.();
    if (worldTours !== undefined)
      services.events.send(reply.raw, ServerEvent.worldTours, worldTours);
  });

  app.post(ApiPath.instanceOpenWindow, async (_request, reply) => {
    services.openWindow();
    return reply.code(HttpStatus.noContent).send();
  });

  app.post(ApiPath.openLink, async (request, reply) => {
    const body = OpenLinkBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    if (services.openLink === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    services.openLink(body.data.url);
    return reply.code(HttpStatus.noContent).send();
  });

  app.put(ApiPath.settingsUiLanguage, async (request, reply) => {
    const body = UiLanguageBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    if (!services.locales.has(body.data.language)) {
      return reply.code(HttpStatus.badRequest).send({ error: 'unknown language' });
    }
    await services.setUiLanguage(body.data.language);
    services.events.broadcast(ServerEvent.uiLanguageChanged, { uiLanguage: body.data.language });
    return reply.code(HttpStatus.noContent).send();
  });

  services.personalRoutes?.(app);

  app.get(ApiPath.i18nLocales, async (): Promise<LocalesResponse> => ({
    sourceLocale: SourceLocale,
    locales: services.locales.summaries(),
    issues: services.locales.report(),
  }));

  app.get(ApiPath.i18nResources, async (request, reply) => {
    const params = I18nResourcesParams.safeParse(request.params);
    if (!params.success)
      return reply.code(HttpStatus.notFound).send({ error: 'unknown namespace' });
    const resources = services.locales.resources(params.data.locale, params.data.namespace);
    if (resources === undefined) {
      return reply.code(HttpStatus.notFound).send({ error: 'unknown locale' });
    }
    return resources;
  });

  app.get(ApiPath.xplaneStatus, async (): Promise<XPlaneLinkStatus> => services.xplaneStatus());

  app.get(ApiPath.airportSearch, async (request, reply) => {
    const query = AirportSearchQuery.safeParse(request.query);
    if (!query.success)
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    return services.airports.search(query.data.q, searchFilters(query.data), query.data.limit);
  });

  app.get(ApiPath.airport, async (request, reply) => {
    const params = AirportParams.safeParse(request.params);
    const airport = params.success ? services.airports.airport(params.data.ident) : undefined;
    if (airport === undefined)
      return reply.code(HttpStatus.notFound).send({ error: 'unknown airport' });
    return airport;
  });

  app.get(ApiPath.airportAbout, async (request, reply) => {
    const params = AirportParams.safeParse(request.params);
    const query = AboutQuery.safeParse(request.query);
    if (!query.success)
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    const airport = params.success ? services.airports.airport(params.data.ident) : undefined;
    if (airport === undefined)
      return reply.code(HttpStatus.notFound).send({ error: 'unknown airport' });
    if (services.aboutAirport === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await services.aboutAirport(airport, query.data.language ?? services.uiLanguage());
    } catch (error) {
      services.logger.warn({ err: error, ident: airport.ident }, 'Wikipedia lookup failed');
      return reply.code(HttpStatus.badGateway).send({ error: 'Wikipedia lookup failed' });
    }
  });

  /** Both ends of a leg from the query, or the reply already sent. */
  const legEnds = (query: unknown) => {
    const parsed = LegQuery.safeParse(query);
    if (!parsed.success) return { error: HttpStatus.badRequest } as const;
    const from = services.airports.airport(parsed.data.from);
    const to = services.airports.airport(parsed.data.to);
    if (from === undefined || to === undefined) return { error: HttpStatus.notFound } as const;
    const end = (airport: typeof from) => ({
      ident: airport.ident,
      latitude: airport.latitude,
      longitude: airport.longitude,
      country: airport.isoCountry,
    });
    return {
      from: end(from),
      to: end(to),
      via: parsed.data.via ?? [],
      language: parsed.data.language,
    } as const;
  };

  app.get(ApiPath.legSights, async (request, reply) => {
    const leg = legEnds(request.query);
    if ('error' in leg) return reply.code(leg.error).send({ error: 'two known airports needed' });
    if (services.legSights === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await services.legSights(leg, leg.language ?? services.uiLanguage());
    } catch (error) {
      services.logger.warn(
        { err: error, from: leg.from.ident, to: leg.to.ident },
        'Wikidata lookup failed',
      );
      return reply.code(HttpStatus.badGateway).send({ error: 'Wikidata lookup failed' });
    }
  });

  app.get(ApiPath.legTerrain, async (request, reply) => {
    const leg = legEnds(request.query);
    if ('error' in leg) return reply.code(leg.error).send({ error: 'two known airports needed' });
    if (services.legTerrain === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await services.legTerrain(leg);
    } catch (error) {
      services.logger.warn(
        { err: error, from: leg.from.ident, to: leg.to.ident },
        'Elevation lookup failed',
      );
      return reply.code(HttpStatus.badGateway).send({ error: 'Elevation lookup failed' });
    }
  });

  app.get(ApiPath.legReportingPoints, async (request, reply) => {
    const leg = legEnds(request.query);
    if ('error' in leg) return reply.code(leg.error).send({ error: 'two known airports needed' });
    if (services.legReportingPoints === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await services.legReportingPoints(leg.from, leg.to);
    } catch (error) {
      services.logger.warn(
        { err: error, from: leg.from.ident, to: leg.to.ident },
        'openAIP lookup failed',
      );
      return reply.code(HttpStatus.badGateway).send({ error: 'openAIP lookup failed' });
    }
  });

  app.get(ApiPath.legAirspaces, async (request, reply) => {
    const leg = legEnds(request.query);
    if ('error' in leg) return reply.code(leg.error).send({ error: 'two known airports needed' });
    if (services.legAirspaces === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await services.legAirspaces(leg.from, leg.to);
    } catch (error) {
      services.logger.warn(
        { err: error, from: leg.from.ident, to: leg.to.ident },
        'openAIP lookup failed',
      );
      return reply.code(HttpStatus.badGateway).send({ error: 'openAIP lookup failed' });
    }
  });

  app.get(ApiPath.settingsSightDensity, async (_request, reply) => {
    if (services.sightDensity === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    return { density: services.sightDensity.get() } satisfies SightDensitySettings;
  });

  app.put(ApiPath.settingsSightDensity, async (request, reply) => {
    const body = SightDensityBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'not a density' });
    if (services.sightDensity === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    await services.sightDensity.set(body.data.density);
    return { density: services.sightDensity.get() } satisfies SightDensitySettings;
  });

  app.get(ApiPath.settingsScoreWeights, async (_request, reply) => {
    if (services.scoreWeights === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    return { weights: services.scoreWeights.get() } satisfies ScoreWeightSettings;
  });

  app.put(ApiPath.settingsScoreWeights, async (request, reply) => {
    const body = ScoreWeightsBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'not weights' });
    if (services.scoreWeights === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    await services.scoreWeights.set(body.data.weights);
    return { weights: services.scoreWeights.get() } satisfies ScoreWeightSettings;
  });

  app.get(ApiPath.settingsSources, async (_request, reply) => {
    if (services.sources === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    return services.sources.settings();
  });

  app.get(ApiPath.settingsPaths, async (_request, reply) => {
    if (services.paths === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    return services.paths.settings();
  });

  app.put(ApiPath.settingsPaths, async (request, reply) => {
    const body = PathsBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'not paths' });
    if (services.paths === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    const blank = (value: string | null) => (value === null || value === '' ? null : value);
    const xplane = body.data.xplane === undefined ? undefined : blank(body.data.xplane);
    if (typeof xplane === 'string' && !(await services.paths.isXPlaneFolder(xplane)))
      return reply.code(HttpStatus.badRequest).send({ error: 'not-xplane-folder' });
    await services.paths.set({
      logbook: blank(body.data.logbook),
      aircraftProfiles: blank(body.data.aircraftProfiles),
      ...(xplane === undefined ? {} : { xplane }),
    });
    return services.paths.settings();
  });

  app.post(ApiPath.settingsPickPath, async (request, reply) => {
    const body = PickPathBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'not a request' });
    if (services.paths === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    const { filter, ...rest } = body.data;
    const path = await services.paths.pick({
      ...rest,
      initial: rest.initial === '' ? null : rest.initial,
      ...(filter === undefined ? {} : { filter }),
    });
    return { path };
  });

  if (services.sceneryFolders !== undefined) {
    registerSceneryFolderRoutes(app, services.sceneryFolders);
  }

  app.put(ApiPath.settingsOpenAipKey, async (request, reply) => {
    const body = OpenAipKeyBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'not a key' });
    if (services.sources === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    const key = body.data.key === null || body.data.key === '' ? null : body.data.key;
    await services.sources.setOpenAipKey(key);
    return services.sources.settings();
  });

  app.post(ApiPath.tourBooklet, async (request, reply) => {
    const params = BookletParams.safeParse(request.params);
    const body = BookletBody.safeParse(request.body);
    if (!params.success || !body.success)
      return reply.code(HttpStatus.badRequest).send({ error: 'tour id and language needed' });
    if (services.printBooklet === undefined || services.tours === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'booklets are not offered' });
    const tour = await services.tours.get(params.data.id);
    if (tour === undefined) return reply.code(HttpStatus.notFound).send({ error: 'unknown tour' });
    try {
      const pdf = await services.printBooklet(tour.id, body.data.language);
      return reply
        .type('application/pdf')
        .header('Content-Disposition', `attachment; filename="booklet.pdf"`)
        .send(pdf);
    } catch (error) {
      services.logger.error({ err: error, tourId: tour.id }, 'booklet could not be printed');
      return reply
        .code(HttpStatus.serviceUnavailable)
        .send({ error: error instanceof Error ? error.message : 'booklet could not be printed' });
    }
  });

  app.get(ApiPath.pilotStatistics, async (_request, reply) => {
    if (services.flights === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'not offered' });
    const { statistics, flown } = await services.flights.statistics((ident) =>
      services.airports.airport(ident),
    );
    const airlines: PilotStatisticsResponse['airlines'][number][] = [];
    for (const summary of (await services.grandTours?.list()) ?? []) {
      if (summary.airline === undefined) continue;
      const grand = await services.grandTours?.get(summary.id);
      if (grand?.airline === undefined) continue;
      const progress = airlineRouteProgress(grand.airline.routes, flown);
      airlines.push({
        id: grand.id,
        name: grand.name,
        airline: grand.airline.name,
        total: progress.total,
        flown: progress.flown,
        percent: progress.percent,
      });
    }
    return { ...statistics, airlines } satisfies PilotStatisticsResponse;
  });

  app.get(ApiPath.taf, async (request, reply) => {
    const query = TafQuery.safeParse(request.query);
    if (!query.success)
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    if (services.tafs === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    const airports = query.data.idents
      .map((ident) => services.airports.airport(ident))
      .filter((airport) => airport !== undefined);
    try {
      return await services.tafs(airports);
    } catch (error) {
      services.logger.warn({ err: error }, 'TAF lookup failed');
      return reply.code(HttpStatus.badGateway).send({ error: 'TAF lookup failed' });
    }
  });

  app.get(ApiPath.metar, async (request, reply) => {
    const query = MetarQuery.safeParse(request.query);
    if (!query.success)
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    if (services.metars === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    const airports = query.data.idents
      .map((ident) => services.airports.airport(ident))
      .filter((airport) => airport !== undefined);
    try {
      return await services.metars(airports);
    } catch (error) {
      services.logger.warn({ err: error }, 'METAR lookup failed');
      return reply.code(HttpStatus.badGateway).send({ error: 'METAR lookup failed' });
    }
  });

  app.get(ApiPath.airportDatabase, async () => services.airports.current());

  app.get(ApiPath.countries, async () => services.airports.countries());
  app.get(ApiPath.customs, async () => customsCoverage());

  // Every airport that passes the filters, for the map; words (q) are ignored.
  app.get(ApiPath.airportMap, async (request, reply) => {
    const query = AirportSearchQuery.safeParse(request.query);
    if (!query.success)
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    return services.airports.mapPoints(searchFilters(query.data));
  });

  // Route candidates (M3). Computing changes nothing, but the body is too
  // rich for a query string, so it is a POST like the later save calls.
  app.post(ApiPath.generatorCandidates, async (request, reply): Promise<GeneratorResult> => {
    const body = GenerateCandidatesInput.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    return api.generateCandidates(body.data);
  });
  app.post(ApiPath.generatorSurprise, async (request, reply): Promise<GeneratorResult> => {
    const body = SurpriseInput.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    return api.surprise(body.data);
  });
  app.post(ApiPath.fieldFood, async (request, reply) => {
    const body = FieldFoodInput.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    if (services.fieldFood === undefined)
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'offline' });
    try {
      return await api.fieldFood({
        ...body.data,
        language: body.data.language ?? services.uiLanguage(),
      });
    } catch (error) {
      services.logger.warn({ err: error }, 'Overpass lookup failed');
      return reply.code(HttpStatus.badGateway).send({ error: 'OpenStreetMap lookup failed' });
    }
  });
  app.post(ApiPath.generatorHamburger, async (request, reply): Promise<GeneratorResult> => {
    const body = HamburgerInput.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    return api.hamburger(body.data);
  });

  // The outline of a country or region the map draws for an area limit.
  app.get(ApiPath.areaOutline, async (request, reply) => {
    const { code } = request.params as { code: string };
    if (services.areaOutline === undefined) {
      return reply.code(HttpStatus.serviceUnavailable).send({ error: 'no area outlines' });
    }
    const outline = await services.areaOutline(code);
    if (outline === undefined) {
      return reply.code(HttpStatus.notFound).send({ error: `no outline of ${code}` });
    }
    return outline;
  });

  registerTourRoutes(app, api);
  if (services.xplane !== undefined) registerXPlaneRoutes(app, services.xplane);
  if (services.flights !== undefined) registerFlightRoutes(app, services.flights);
  if (services.companion !== undefined) registerCompanionRoutes(app, services.companion);
  const catalogs = services.catalogs;
  const library = services.tours;
  if (catalogs !== undefined && library !== undefined) {
    registerCatalogRoutes(app, {
      settings: catalogs.settings,
      setUrls: catalogs.setUrls,
      service: new CatalogService({
        urls: () => catalogs.settings().urls,
        fetchBytes: catalogs.fetchBytes,
        cache: catalogs.cache,
        installedVersion: async (id) => (await library.get(id))?.version,
        importPackage: (bytes) => api.importPackage(bytes),
        now: () => new Date(),
      }),
    });
  }

  // Downloads a new OurAirports snapshot and refreshes; progress arrives as events.
  app.post(ApiPath.ourAirportsUpdate, async (_request, reply) => {
    void services.airports.updateOurAirports();
    return reply.code(HttpStatus.accepted).send(services.airports.current());
  });

  // Starts a refresh and answers at once; progress arrives as events.
  app.post(ApiPath.airportDatabaseRefresh, async (request, reply) => {
    const body = RefreshBody.safeParse(request.body ?? {});
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    void services.airports.refresh(body.data.force ?? false);
    return reply.code(HttpStatus.accepted).send(services.airports.current());
  });

  app.post(ApiPath.i18nReload, async (_request, reply) => {
    await services.locales.reload();
    services.events.broadcast(ServerEvent.localesReloaded, {});
    return reply.code(HttpStatus.noContent).send();
  });

  await app.register(fastifyStatic, { root: services.webRoot, index: ['index.html'] });

  app.addHook('onClose', async () => services.events.closeAll());
  return app;
}
