/**
 * The HTTP surface of the local server: the UI page, the JSON API and the
 * event stream. Route handlers stay thin; they validate input with Zod and
 * delegate to the services passed in, so the same services can later be
 * reached from the CLI and the MCP server (plan, section 15).
 */
import Fastify, { LogController } from 'fastify';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import {
  AllI18nNamespaces,
  ApiPath,
  Application,
  ServerEvent,
  SourceLocale,
  type AirportAbout,
  type GeneratorResult,
  type HealthResponse,
  type I18nNamespace,
  type LocalesResponse,
  type MetarReports,
  type XPlaneLinkStatus,
} from '@xtour/core';
import {
  GenerateCandidatesInput,
  TourApi,
  type AboutAirport,
  type MetarAirport,
  type TourApiOptions,
  type TourLibrary,
} from '@xtour/api';
import type { AirportDatabaseService } from '../airports/airport-database-service';
import type { Logger } from '../logging';
import type { LocaleStore } from '../i18n/locale-store';
import { HttpStatus, MillisecondsPerSecond } from '../server.constants';
import type { EventHub } from './event-hub';
import { AirportSearchQuery, searchFilters } from './airport-search-query';
import type { RequestGuard } from './request-guard';
import { registerTourRoutes } from './tour-routes';
import { registerXPlaneRoutes } from './xplane-routes';
import { registerFlightRoutes } from './flight-routes';
import type { FlightService } from '../flight/flight-service';
import type { UkrainianAirfieldsService } from '../airports/ukrainian-airfields-service';
import type { XPlaneService } from '../xplane/xplane-service';

export interface HttpServerServices {
  readonly logger: Logger;
  readonly guard: RequestGuard;
  readonly events: EventHub;
  readonly locales: LocaleStore;
  readonly webRoot: string;
  readonly startedAt: number;
  readonly uiLanguage: () => string;
  readonly setUiLanguage: (language: string) => Promise<void>;
  /** The Ukrainian airfields repository (Phase 2); absent: not offered. */
  readonly ukrainianAirfields?: UkrainianAirfieldsService;
  readonly openWindow: () => void;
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
  >;
  /** The tour library (M5); absent: the tour endpoints answer 503. */
  readonly tours?: TourLibrary;
  /** X-Plane's `Output/FMS plans` folder, when X-Plane is known. */
  readonly fmsFolder?: () => string | undefined;
  /** Online lookups (tour pictures); absent in tests and offline use. */
  readonly findPicture?: TourApiOptions['findPicture'];
  /** What Wikipedia says about an airport; absent: the endpoint answers 503. */
  readonly aboutAirport?: (airport: AboutAirport, language: string) => Promise<AirportAbout>;
  /** The tour booklet as a PDF; absent: the endpoint answers 503. */
  readonly printBooklet?: (tourId: string, language: string) => Promise<Buffer>;
  /** The latest METARs; absent: the endpoint answers 503. */
  readonly metars?: (airports: readonly MetarAirport[]) => Promise<MetarReports>;
}

/** Longest folder path the settings take (Windows allows 32767). */
const MaxPathLength = 1024;
const RepositoryBody = z.object({ repository: z.string().max(MaxPathLength).nullable() });
const UiLanguageBody = z.object({ language: z.string().min(1) });
const MaxQueryLength = 100;
const AirportParams = z.object({ ident: z.string().min(1).max(MaxQueryLength) });
const AboutQuery = z.object({ language: z.string().min(1).max(MaxQueryLength).optional() });
const BookletParams = z.object({ id: z.string().min(1).max(MaxQueryLength) });
const BookletBody = z.object({ language: z.string().min(1).max(MaxQueryLength) });
const MaxMetarAirports = 10;
const MetarQuery = z.object({
  idents: z
    .string()
    .min(1)
    .max(MaxQueryLength)
    .transform((value) => [...new Set(value.split(',').filter((ident) => ident !== ''))])
    .pipe(z.array(z.string()).min(1).max(MaxMetarAirports)),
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
  });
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
  });

  app.post(ApiPath.instanceOpenWindow, async (_request, reply) => {
    services.openWindow();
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

  const ukrainianAirfields = services.ukrainianAirfields;
  if (ukrainianAirfields !== undefined) {
    app.get(ApiPath.ukrainianAirfields, async () => ukrainianAirfields.get());
    app.put(ApiPath.ukrainianAirfields, async (request, reply) => {
      const body = RepositoryBody.safeParse(request.body);
      if (!body.success) {
        return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
      }
      return ukrainianAirfields.setRepository(body.data.repository);
    });
  }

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

  registerTourRoutes(app, api);
  if (services.xplane !== undefined) registerXPlaneRoutes(app, services.xplane);
  if (services.flights !== undefined) registerFlightRoutes(app, services.flights);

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
