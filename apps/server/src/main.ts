/**
 * Entry point of the application: the composition root.
 *
 * Start-up, in order (plan, section 2):
 *
 * 1. Find the data folders and open the log.
 * 2. If another instance runs, ask it to show its window and exit.
 * 3. Load settings and translations; locate the shipped assets.
 * 4. Listen on 127.0.0.1 (preferred port, or any free one).
 * 5. Record this instance, show the tray icon, open the UI window.
 *
 * The process keeps running after the window closes, so recording continues;
 * only "Quit" in the tray (or a termination signal) stops it.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import {
  AirportDatabaseState,
  companionState,
  badgesOfFlight,
  type CompanionBadge,
  type CompanionState,
  sightsAround,
  companionStrip,
  sightLookText,
  airportFmsCode,
  coursePosition,
  legVia,
  pathPosition,
  RouteStripLimit,
  type GeoPoint,
  type RouteStrip,
  type Sight,
  type RecorderStatus,
  type MetarReport,
  Application,
  CommonKey,
  FlightFormat,
  FmsFormat,
  I18nNamespace,
  ServerEvent,
  type WorldToursProgress,
  TestPresetId,
  GrandTourFormat,
  SeriesFormat,
  TourFormat,
  mergeLogbooks,
  parseLnmPerf,
  countriesOnTheWay,
} from '@xtour/core';
import {
  FlightLibrary,
  TourApi,
  GrandTourLibrary,
  SeriesLibrary,
  EventLibrary,
  AircraftProfileLibrary,
  AwardLibrary,
  BadgeStore,
  TimetableLibrary,
  AirlineData,
  ScheduleData,
  TourLibrary,
  addTestTours,
  addBuiltInGrandTours,
  addBuiltInWorldTours,
  readPreviousTexts,
  refreshWorldTourTexts,
  type WorldToursProgressReport,
  readWorldTours,
  localizeTestTours,
  airportAboutLookup,
  folderReportingPointStore,
  folderAirspaceStore,
  folderCatalogCache,
  httpFetchBytes,
  airspacesLookup,
  folderSightStore,
  httpFetchWithKey,
  legSightsLookup,
  fieldFoodLookup,
  nearestSettlementLookup,
  shippedSights,
  folderFoodStore,
  OverpassTimeoutMs,
  routeTerrainLookup,
  pacedElevation,
  folderTerrainStore,
  reportingPointsLookup,
  WikimediaUserAgent,
  findWikimediaPicture,
  httpFetchJson,
  oneAtATime,
  metarLookup,
  tafLookup,
  type TestTourText,
  type BadgesResult,
} from '@xtour/api';
import {
  PlatformKind,
  detectPlatform,
  littleNavmapPerformanceFile,
  littleNavmapPlansFolder,
  littleNavmapSettingsFile,
  littleNavmapLogbookFile,
  LittleNavmapLogbookReader,
  openFile,
  openLink,
  resolveAppDirectories,
  XPlaneLogbookReader,
  logbookFiles,
  pickPath,
} from '@xtour/platform';
import { bookletPrinter } from './booklet-printer';
import { CompanionPairing } from './companion/companion-pairing';
import { CompanionServer } from './companion/companion-server';
import { companionPage } from './companion/companion-page';
import { companionControl } from './companion/companion-control';
import { companionLines } from './companion/companion-lines';
import path from 'node:path';
import { NavdataService } from '@xtour/data';
import { AirportDatabaseService } from './airports/airport-database-service';
import { SceneryFoldersService } from './airports/scenery-folders-service';
import { resolveAssetPaths } from './assets';
import { FlightService } from './flight/flight-service';
import { personalFeatures, personalRoutes } from './personal';

/** Set to true by the bundler (see scripts/build-server.mjs). */
declare const XTOUR_BUNDLED: boolean | undefined;
import { EventHub } from './http/event-hub';
import { createHttpServer, type HttpServer } from './http/http-server';
import { RequestGuard } from './http/request-guard';
import { LocaleStore } from './i18n/locale-store';
import {
  createLogger,
  installFatalErrorHandler,
  type Logger,
  type ReportFatal,
  FatalExitCode,
} from './logging';
import {
  AnyFreePort,
  CommandLineSwitch,
  FileName,
  FirstUserArgumentIndex,
  LoopbackHost,
  SessionTokenBytes,
  LogbookPollMs,
  SparqlTimeoutMs,
} from './server.constants';
import { SettingsStore, type Settings } from './settings';
import { InstanceFile, handOffToRunningInstance } from './single-instance';
import { HelperProcessTrayIcon, NoTrayIcon, type TrayIcon } from './tray/tray-icon';
import { UiWindowController } from './ui-window-controller';
import { AreaOutlines } from './areas/area-outlines';
import { PluginInstaller } from './xplane/plugin-installer';
import { PluginLinkServer } from './xplane/plugin-link-server';
import { XPlaneService } from './xplane/xplane-service';
import {
  XPlaneStatusTracker,
  discoverXPlaneInstallation,
  writePluginConnectionFile,
  type InstallationLookup,
} from './xplane/xplane-integration';
import { latestLookup } from './companion/latest-lookup';

/** How long the companion keeps the destination's METAR before asking again. */
const CompanionMetarMinutes = 5;
/** The companion shows a flight's new badges this long after it ended. */
const CompanionBadgeMinutes = 60;
const MillisecondsPerMinute = 60_000;

/** Set once the log is open; until then errors can only go to stderr. */
let reportFatal: ReportFatal | undefined;

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(FirstUserArgumentIndex));
  const platform = detectPlatform();
  const directories = resolveAppDirectories({
    platform,
    homeDirectory: os.homedir(),
    env: process.env,
  });
  await mkdir(directories.data, { recursive: true });
  await mkdir(directories.locales, { recursive: true });

  const logger = createLogger({
    logDirectory: directories.logs,
    logToConsole: args.has(CommandLineSwitch.logToConsole),
  });
  reportFatal = installFatalErrorHandler(process, logger, (code) => process.exit(code));
  logger.info({ version: Application.version, platform, pid: process.pid }, 'starting');

  const instanceFile = new InstanceFile(directories.data);
  if ((await handOffToRunningInstance(instanceFile)) === 'handed-off') {
    logger.info('another instance is running; asked it to open its window');
    logger.flush();
    return;
  }

  const settingsStore = new SettingsStore(directories.config);
  const loadedSettings = await settingsStore.load();
  if (loadedSettings.kind === 'invalid') {
    logger.warn(
      {
        file: settingsStore.filePath,
        backup: loadedSettings.backup,
        problem: loadedSettings.problem,
      },
      'settings file is invalid; kept a copy and using defaults',
    );
  }
  const settingsBackup = loadedSettings.kind === 'invalid' ? loadedSettings.backup : null;
  let settings: Settings = loadedSettings.settings;

  const assets = await resolveAssetPaths(directories.data);
  const locales = new LocaleStore(
    { builtIn: assets.builtInLocales, user: directories.locales },
    logger,
  );
  await locales.reload();

  settings = await completeXPlaneSettings(
    settings,
    settingsStore,
    { platform, homeDirectory: os.homedir(), env: process.env },
    logger,
  );
  const { pluginLinkPort } = settings.xplane;
  // Changes when another folder is chosen in Settings (useXPlaneFolder).
  let installationPath = settings.xplane.installationPath;
  const pluginLinkToken = settings.xplane.pluginLinkToken ?? '';
  const writeConnectionFile = async (): Promise<boolean> =>
    installationPath !== null &&
    (await writePluginConnectionFile(
      installationPath,
      platform,
      { port: pluginLinkPort, token: pluginLinkToken },
      logger,
    ));
  const pluginInstalled = await writeConnectionFile();

  const sessionToken = randomBytes(SessionTokenBytes).toString('hex');
  let port = AnyFreePort;
  const portOf = (): number => port;
  const events = new EventHub();
  let tray: TrayIcon = new NoTrayIcon();
  const broadcastXPlane = (): void => events.broadcast(ServerEvent.xplaneStatus, xplane.status());
  const xplane = new XPlaneStatusTracker(
    installationPath,
    pluginInstalled,
    () => pluginLink.connectedPlugin,
  );
  const pluginLink: PluginLinkServer = new PluginLinkServer(
    pluginLinkToken,
    {
      onConnectionChanged: () => {
        xplane.connectionChanged();
        if (pluginLink.connectedPlugin === undefined) {
          flightService.connectionLost();
          flightService.aircraft(null);
        }
        broadcastXPlane();
      },
      onTelemetry: (sample) => {
        xplane.recordTelemetry(sample);
        flightService.telemetry(sample);
        broadcastXPlane();
      },
      onSimEvent: (event) => {
        logger.info({ event }, 'simulator event');
        flightService.simEvent(event.event, event.index);
      },
      onAircraft: (aircraft) => {
        logger.info({ icao: aircraft.icao, path: aircraft.relativePath }, 'aircraft');
        xplane.recordAircraft(aircraft);
        const { icao, tailNumber, relativePath, maxWeightKg, engines, retractableGear } = aircraft;
        flightService.aircraft({
          icao,
          tailNumber,
          relativePath,
          maxWeightKg,
          ...(engines === undefined ? {} : { engines }),
          ...(retractableGear === undefined ? {} : { retractableGear: retractableGear === 1 }),
        });
        broadcastXPlane();
      },
      onCompanionRequest: async () => companionLines(await companionNow(), companionText),
      onRefused: (reason) => {
        xplane.recordRefusal(reason);
        broadcastXPlane();
      },
    },
    logger,
  );
  const tours = new TourLibrary(
    path.join(directories.data, TourFormat.folder),
    `${Application.displayName} ${Application.version}`,
  );
  const sceneryFolders = new SceneryFoldersService({
    folders: () => settings.sceneryFolders,
    saveFolders: async (folders) => {
      settings = { ...settings, sceneryFolders: [...folders] };
      await settingsStore.save(settings);
    },
    database: {
      read: (work) => airports.read(work),
      write: (work) => airports.write(work),
    },
    onChanged: (scanning) => events.broadcast(ServerEvent.sceneryFolders, { scanning }),
    now: () => new Date(),
    logger,
  });
  const xplaneService = new XPlaneService({
    tracker: xplane,
    installer: new PluginInstaller({
      bundleFolder: assets.plugin,
      xplaneRoot: () => installationPath,
      platform,
      logger,
    }),
    link: pluginLink,
    tours,
    airportStarts: (ident) => airports.airportStarts(ident),
    airport: (ident) => airports.airport(ident),
    recorder: () => flightService.status(),
    icaoOf: (ident) => airportFmsCode(airports.airport(ident), navdata.airportCodes()),
    lastAircraft: () => flightService.lastAircraft(),
    writeConnectionFile,
    onChanged: broadcastXPlane,
    now: () => new Date(),
  });
  await xplaneService.refreshPluginState();
  const logbookReader = new XPlaneLogbookReader(
    () => installationPath,
    () => settings.paths.logbook,
  );
  // Little Navmap's logbook, where Little Navmap keeps it: its X-Plane flights count too.
  const lnmLogbookReader = new LittleNavmapLogbookReader(() =>
    littleNavmapLogbookFile(
      littleNavmapSettingsFile({ platform, homeDirectory: os.homedir(), env: process.env }),
    ),
  );
  const navdata = new NavdataService({
    xplaneRoot: () => installationPath,
    indexFile: path.join(directories.data, FileName.approachIndex),
    logger,
  });
  // IFR tours need to know which airports have approaches: find out early.
  void navdata.indexApproaches();
  void navdata.loadAirportCodes();
  const flightService: FlightService = new FlightService({
    flights: new FlightLibrary(path.join(directories.data, FlightFormat.folder)),
    tours,
    airports: () => airports.generatorPool(),
    newId: randomUUID,
    application: `${Application.displayName} ${Application.version}`,
    now: () => new Date(),
    logger,
    logbook: async () => {
      const [xplane, littleNavmap] = await Promise.all([
        logbookReader.read(),
        lnmLogbookReader.read().catch((error: unknown) => {
          logger.warn({ err: error }, "Little Navmap's logbook could not be read");
          return { entries: [], changed: false };
        }),
      ]);
      return {
        entries: mergeLogbooks(xplane.entries, littleNavmap.entries),
        changed: xplane.changed || littleNavmap.changed,
      };
    },
    onTourChanged: (tour) => events.broadcast(ServerEvent.toursChanged, { changed: [tour.id] }),
    onChanged: (status) => {
      tray.setRecording(status.enabled);
      events.broadcast(ServerEvent.recorder, status);
    },
  });
  await flightService.load();
  // X-Plane writes its logbook when a flight ends: look for new lines now and then.
  const logbookTimer = setInterval(() => {
    flightService.matchLogbook().catch((error: unknown) => {
      logger.warn({ err: error }, 'logbook matching failed');
    });
  }, LogbookPollMs);
  logbookTimer.unref();
  const airports = new AirportDatabaseService({
    databaseFile: path.join(directories.data, FileName.airportDatabase),
    xplaneRoot: () => installationPath,
    ourAirportsDirectory: assets.ourAirports,
    ourAirportsDownloadDirectory: path.join(directories.data, FileName.ourAirportsDownload),
    logger,
    onStatusChanged: (status) => {
      events.broadcast(ServerEvent.airportDatabase, status);
      if (status.state === AirportDatabaseState.ready) addTheTestTours();
    },
  });
  // Online lookups: tour pictures (Wikimedia).
  // Wikipedia and Commons, one request at a time; the weather service apart.
  const fetchJson = httpFetchJson();
  const wikimediaJson = oneAtATime(fetchJson);
  // The three test tours and the built-in grand tours, in the library once the airports are ready.
  const testTourApi = new TourApi({
    airports,
    tours,
    grandTours: new GrandTourLibrary(path.join(directories.data, GrandTourFormat.folder)),
  });
  let testTours: Promise<void> = Promise.resolve();
  /** How far adding the World VFR tours got; undefined when not adding. */
  let worldToursProgress: WorldToursProgress | undefined;
  const addTheTestTours = (): void => {
    testTours = testTours.then(async () => {
      try {
        const texts = (id: TestPresetId) =>
          Object.fromEntries(
            locales
              .summaries()
              .map((entry) => [entry.locale, testTourText(locales, entry.locale, id)]),
          );
        const localized = await localizeTestTours(testTourApi, texts);
        if (localized.length > 0) logger.info({ localized }, 'test tours given briefings');
        const added = await addTestTours(
          testTourApi,
          (id) => testTourText(locales, settings.ui.language, id),
          path.join(directories.data, FileName.testTours),
          texts,
        );
        if (added.length > 0 || localized.length > 0) {
          logger.info({ added }, 'test tours added');
          events.broadcast(ServerEvent.toursChanged, { added });
        }
      } catch (error) {
        logger.error({ err: error }, 'test tours could not be added');
      }
      // The grand tours that come with the app (Great Loop of Poland).
      try {
        const builtIn = await addBuiltInGrandTours(
          testTourApi,
          path.join(directories.data, FileName.builtInGrandTours),
        );
        if (builtIn.failed.length > 0) {
          logger.warn({ failed: builtIn.failed }, 'built-in grand tours not added yet');
        }
        // No return when none were added: the World VFR tours below still run.
        if (builtIn.added.length > 0) {
          logger.info({ added: builtIn.added }, 'built-in grand tours added');
          events.broadcast(ServerEvent.toursChanged, { added: builtIn.added });
        }
      } catch (error) {
        logger.error({ err: error }, 'built-in grand tours could not be added');
      }
      // The World VFR tours: one or more for every country (data/world-tours).
      try {
        const { tours: worldTours, broken } = await readWorldTours(assets.worldTours);
        const showProgress: WorldToursProgressReport = (progress) => {
          // The list fills batch by batch; the page shows how far it got.
          if (progress.added.length > 0) {
            events.broadcast(ServerEvent.toursChanged, { added: progress.added });
          }
          const state: WorldToursProgress = {
            done: progress.done,
            total: progress.total,
            finished: progress.finished,
          };
          worldToursProgress = progress.finished ? undefined : state;
          events.broadcast(ServerEvent.worldTours, state);
        };
        if (broken.length > 0) logger.warn({ broken }, 'world tours not read');
        const world = await addBuiltInWorldTours(
          testTourApi,
          worldTours,
          path.join(directories.data, FileName.builtInWorldTours),
          settings.ui.language,
          showProgress,
        );
        if (world.failed.length > 0) {
          logger.warn({ failed: world.failed }, 'world tours not added yet');
        }
        if (world.added.length > 0) {
          logger.info({ added: world.added.length }, 'world tours added');
        }
        // Better texts in a new version reach the tours the pilot has not edited.
        const refreshed = await refreshWorldTourTexts(
          testTourApi,
          worldTours,
          path.join(directories.data, FileName.builtInWorldTours),
          settings.ui.language,
          await readPreviousTexts(path.join(assets.worldTours, 'previous', '0.9.6.json')),
          showProgress,
        );
        if (refreshed.failed.length > 0) {
          logger.warn({ failed: refreshed.failed }, 'world tour texts not written yet');
        }
        if (refreshed.updated.length > 0 || refreshed.edited.length > 0) {
          logger.info(
            { updated: refreshed.updated.length, kept: refreshed.edited },
            'world tour texts refreshed',
          );
        }
        if (refreshed.updated.length > 0) {
          events.broadcast(ServerEvent.toursChanged, { changed: refreshed.updated });
        }
      } catch (error) {
        logger.error({ err: error }, 'world tours could not be added');
      }
    });
  };
  /**
   * Starts using the X-Plane folder chosen in Settings at once: the plugin's
   * connection file is written there and its airports are read. None chosen
   * (null): the folder X-Plane's installer knows, as at start.
   */
  const useXPlaneFolder = async (chosen: string | null): Promise<void> => {
    const folder =
      chosen ??
      (await discoverXPlaneInstallation({
        platform,
        homeDirectory: os.homedir(),
        env: process.env,
      })) ??
      null;
    if (folder === installationPath) return;
    logger.info({ installationPath: folder }, 'X-Plane folder changed');
    installationPath = folder;
    await xplaneService.useInstallation(folder);
    void navdata.indexApproaches();
    void navdata.loadAirportCodes();
    void airports.folderChanged();
  };
  const windows = new UiWindowController({
    platform,
    browserProfileDirectory: directories.browserProfile,
    sessionToken,
    portOf,
    events,
    tray: () => tray,
    logger,
  });

  // Personal features of the author's builds only (src/personal.ts). The
  // check stays here, not in personal.ts, so the bundler drops their code.
  const personal =
    typeof XTOUR_BUNDLED === 'undefined' && personalFeatures()
      ? await personalRoutes({
          configDirectory: directories.config,
          xplaneRoot: () => installationPath,
        })
      : undefined;

  const areaOutlines = new AreaOutlines(assets.areas);
  const legSights = legSightsLookup({
    fetchJson: oneAtATime(httpFetchJson(WikimediaUserAgent, SparqlTimeoutMs)),
    store: folderSightStore(path.join(directories.data, FileName.sights)),
  });
  const legTerrain = routeTerrainLookup({
    fetchJson: oneAtATime(pacedElevation(httpFetchJson(WikimediaUserAgent))),
    store: folderTerrainStore(path.join(directories.data, FileName.terrain)),
  });
  // The current leg's sights and ground for the companion: looked up once per leg, never waited for.
  const companionSights = latestLookup<readonly Sight[]>([]);
  const companionTerrain = latestLookup<RouteStrip | null>(null);
  const companionLegExtras = (
    leg: CompanionState['current'],
    via: readonly GeoPoint[],
  ): Pick<CompanionState, 'sights' | 'strip'> => {
    const position = flightService.position();
    if (leg === null || position === undefined) return {};
    const from = airports.airport(leg.from.ident);
    const to = airports.airport(leg.to.ident);
    if (from === undefined || to === undefined) return {};
    const language = settings.ui.language;
    const ends = `${leg.from.ident}>${leg.to.ident}`;
    const density = settings.ui.sightDensity;
    const sights = companionSights(`${ends}:${language}:${density}`, () =>
      legSights({ from, to }, language, density),
    );
    const way = via.map((point) => `${point.latitude},${point.longitude}`).join(';');
    const strip = companionTerrain(`${ends}:${way}`, () =>
      legTerrain({
        from: { ident: from.ident, latitude: from.latitude, longitude: from.longitude },
        to: { ident: to.ident, latitude: to.latitude, longitude: to.longitude },
        via,
      }),
    );
    const onWay = strip?.path === undefined ? undefined : pathPosition(strip.path, position);
    const aircraft =
      position.altitudeFeet === undefined ||
      (onWay !== undefined && onWay.offNm > RouteStripLimit.maxOffNm)
        ? null
        : {
            alongNm: onWay?.alongNm ?? coursePosition(from, to, position).alongNm,
            altitudeFeet: position.altitudeFeet,
          };
    return {
      sights: sightsAround(sights ?? [], position).map((sight) => ({
        ...sight,
        look: sightLookText(sight, companionText, language),
      })),
      ...(strip === undefined || strip === null ? {} : { strip: companionStrip(strip, aircraft) }),
    };
  };
  const metars = metarLookup(fetchJson);

  // The second-screen companion: its own listener on the home network,
  // only while it is on (plan, section 22.1, item 2).
  // The tablet and the window inside X-Plane both ask every few seconds;
  // the destination's METAR is looked up again only after a while.
  let companionMetar: { ident: string; at: number; report: MetarReport | null } | undefined;
  // The badges of the flight that just ended: worked out once per flight.
  // Set once the HTTP server (and its API) is up.
  let listBadges: (() => Promise<BadgesResult>) | undefined;
  let companionBadges:
    | {
        flightId: string;
        levels: Promise<readonly { id: string; level: number; levels: number }[]>;
      }
    | undefined;
  const lastFlightBadges = async (
    lastFlight: RecorderStatus['lastFlight'],
  ): Promise<CompanionBadge[]> => {
    if (
      lastFlight === null ||
      Date.now() - Date.parse(lastFlight.endedAt) > CompanionBadgeMinutes * MillisecondsPerMinute
    )
      return [];
    if (companionBadges?.flightId !== lastFlight.id) {
      if (listBadges === undefined) return [];
      const levels = listBadges().then(
        ({ badges }) =>
          badgesOfFlight(badges, lastFlight.id).map(({ id, level, levels }) => ({
            id,
            level,
            levels,
          })),
        () => [],
      );
      companionBadges = { flightId: lastFlight.id, levels };
    }
    return (await companionBadges.levels).map((badge) => ({
      name: companionText(`badges.${badge.id}.name`),
      level: badge.level,
      levels: badge.levels,
    }));
  };
  const companionNow = async (): Promise<CompanionState> => {
    const status = flightService.status();
    const newBadges = await lastFlightBadges(status.lastFlight);
    const tour = status.activeTourId === null ? undefined : await tours.get(status.activeTourId);
    const extrasOf = (view: CompanionState) => {
      const leg = view.current === null ? undefined : tour?.legs[view.current.index];
      return companionLegExtras(view.current, leg === undefined ? [] : legVia(leg));
    };
    const airport = (ident: string) => airports.airport(ident);
    const view = companionState({
      tour,
      status,
      airport,
      metar: null,
      flight: flightService.snapshot(),
      now: new Date(),
    });
    const destination = view.current?.to.ident;
    const known = destination === undefined ? undefined : airports.airport(destination);
    if (known === undefined || destination === undefined)
      return { ...view, newBadges, ...extrasOf(view) };
    const fresh =
      companionMetar?.ident === destination &&
      Date.now() - companionMetar.at < CompanionMetarMinutes * MillisecondsPerMinute;
    if (!fresh) {
      const reports = await metars([known]).catch(() => undefined);
      companionMetar = {
        ident: destination,
        at: Date.now(),
        report: reports?.[destination] ?? null,
      };
    }
    return { ...view, metar: companionMetar?.report ?? null, newBadges, ...extrasOf(view) };
  };
  const companionText = (key: string): string =>
    locales.translate(settings.ui.language, I18nNamespace.common, key);
  const companionPairing = new CompanionPairing();
  const companionServer = new CompanionServer({
    pairing: companionPairing,
    page: () => companionPage(companionText, settings.ui.language),
    state: companionNow,
  });
  const companion = companionControl({
    pairing: companionPairing,
    server: companionServer,
    settings: () => settings.companion,
    saveEnabled: async (enabled) => {
      settings = { ...settings, companion: { ...settings.companion, enabled } };
      await settingsStore.save(settings);
    },
  });
  const server = await createHttpServer({
    logger,
    guard: new RequestGuard(sessionToken, portOf),
    events,
    locales,
    webRoot: assets.webRoot,
    startedAt: Date.now(),
    worldTours: () => worldToursProgress,
    areaOutline: (code) => areaOutlines.outline(code),
    regionName: (code) => airports.regionName(code),
    uiLanguage: () => settings.ui.language,
    settingsBackup: () => settingsBackup,
    setUiLanguage: async (language) => {
      settings = { ...settings, ui: { ...settings.ui, language } };
      await settingsStore.save(settings);
      tray.setLabels(trayLabels(locales, language));
    },
    sightDensity: {
      get: () => settings.ui.sightDensity,
      set: async (sightDensity) => {
        settings = { ...settings, ui: { ...settings.ui, sightDensity } };
        await settingsStore.save(settings);
      },
    },
    openWindow: () => windows.openOrFocus(),
    openLink: (url) =>
      openLink(platform, url, (error) =>
        logger.error({ err: error }, 'could not open a link in the browser'),
      ),
    xplaneStatus: () => xplane.status(),
    xplane: xplaneService,
    flights: flightService,
    ...(personal === undefined ? {} : { personalRoutes: personal }),
    airports,
    tours,
    grandTours: new GrandTourLibrary(path.join(directories.data, GrandTourFormat.folder)),
    series: new SeriesLibrary(path.join(directories.data, SeriesFormat.folder)),
    ownEvents: new EventLibrary(directories.data),
    awards: new AwardLibrary(directories.data),
    badges: new BadgeStore(directories.data),
    islands: () => areaOutlines.islands(),
    sights: shippedSights([assets.areas]),
    aircraftProfiles: new AircraftProfileLibrary(
      directories.data,
      () => settings.paths.aircraftProfiles,
    ),
    timetables: new TimetableLibrary(directories.data),
    ferryText: {
      locales: () => locales.summaries().map((entry) => entry.locale),
      text: (locale, key) => locales.translate(locale, I18nNamespace.common, key),
    },
    airlineData: new AirlineData(
      path.join(directories.data, 'airlines'),
      httpFetchBytes(WikimediaUserAgent),
    ),
    scheduleData: new ScheduleData(path.join(directories.data, 'airlines', 'schedules')),
    onScheduleProgress: (progress) => events.broadcast(ServerEvent.scheduleImport, progress),
    navdata,
    fmsFolder: () =>
      installationPath === null ? undefined : path.join(installationPath, ...FmsFormat.folder),
    littleNavmapFolder: async () => {
      const environment = { platform, homeDirectory: os.homedir(), env: process.env };
      const settingsText = await readFile(littleNavmapSettingsFile(environment), 'utf8').catch(
        () => undefined,
      );
      return littleNavmapPlansFolder(environment, settingsText);
    },
    littleNavmapPerformance: async () => {
      const environment = { platform, homeDirectory: os.homedir(), env: process.env };
      const settingsText = await readFile(littleNavmapSettingsFile(environment), 'utf8').catch(
        () => undefined,
      );
      const file = littleNavmapPerformanceFile(settingsText);
      if (file === undefined) return undefined;
      const text = await readFile(file, 'utf8').catch(() => undefined);
      return text === undefined ? undefined : parseLnmPerf(text, path.basename(file));
    },
    openPlan: (file) => openFile(platform, file),
    aboutAirport: airportAboutLookup(wikimediaJson),
    printBooklet: bookletPrinter({
      platform,
      env: process.env,
      origin: () => `http://${LoopbackHost}:${port}`,
      workDirectory: os.tmpdir(),
      logger,
    }),
    metars,
    nearestSettlement: nearestSettlementLookup(
      oneAtATime(httpFetchJson(WikimediaUserAgent, SparqlTimeoutMs)),
    ),
    fieldFood: fieldFoodLookup({
      fetchJson: oneAtATime(httpFetchJson(WikimediaUserAgent, OverpassTimeoutMs)),
      store: folderFoodStore(path.join(directories.data, FileName.food)),
    }),
    tafs: tafLookup(fetchJson),
    companion,
    legSights: (leg, language) => legSights(leg, language, settings.ui.sightDensity),
    legTerrain,
    legReportingPoints: reportingPointsLookup({
      apiKey: () => settings.sources.openAipApiKey,
      fetchWithKey: httpFetchWithKey(WikimediaUserAgent),
      store: folderReportingPointStore(path.join(directories.data, FileName.reportingPoints)),
      now: () => new Date(),
    }),
    legAirspaces: airspacesLookup({
      apiKey: () => settings.sources.openAipApiKey,
      fetchWithKey: httpFetchWithKey(WikimediaUserAgent),
      store: folderAirspaceStore(path.join(directories.data, FileName.airspaces)),
      now: () => new Date(),
      countriesOnTheWay: async (from, to) =>
        countriesOnTheWay(from, to, await areaOutlines.countries()),
    }),
    catalogs: {
      settings: () => ({ urls: settings.catalogs.urls }),
      setUrls: async (urls) => {
        settings = { ...settings, catalogs: { urls: [...urls] } };
        await settingsStore.save(settings);
      },
      fetchBytes: httpFetchBytes(WikimediaUserAgent),
      cache: folderCatalogCache(path.join(directories.data, FileName.catalogs)),
    },
    scoreWeights: {
      get: () => settings.generator.scoreWeights,
      set: async (weights) => {
        settings = { ...settings, generator: { ...settings.generator, scoreWeights: weights } };
        await settingsStore.save(settings);
      },
    },
    sceneryFolders,
    paths: {
      settings: async () => {
        const logbookRead = logbookReader.where();
        const folder = settings.paths.aircraftProfiles;
        return {
          ...settings.paths,
          xplane: settings.xplane.installationPath,
          xplaneInUse: installationPath,
          logbookRead,
          logbookFiles: logbookRead === null ? 0 : (await logbookFiles(logbookRead)).length,
          aircraftProfilesFound:
            folder !== null && (await stat(folder).catch(() => null))?.isDirectory() === true,
        };
      },
      set: async ({ xplane, ...paths }) => {
        settings = {
          ...settings,
          paths,
          ...(xplane === undefined
            ? {}
            : { xplane: { ...settings.xplane, installationPath: xplane } }),
        };
        await settingsStore.save(settings);
        if (xplane !== undefined) await useXPlaneFolder(xplane);
        // The flights match the logbook again with the new file.
        await flightService.matchLogbook().catch((error: unknown) => {
          logger.warn({ err: error }, 'logbook matching failed');
        });
      },
      pick: (request) => pickPath(request),
      isXPlaneFolder: async (folder) =>
        (await stat(path.join(folder, 'Resources', 'plugins')).catch(() => null))?.isDirectory() ===
        true,
    },
    sources: {
      settings: () => ({ openAipKey: settings.sources.openAipApiKey !== null }),
      setOpenAipKey: async (key) => {
        settings = { ...settings, sources: { ...settings.sources, openAipApiKey: key } };
        await settingsStore.save(settings);
      },
    },
    findPicture: (places, avoid) =>
      findWikimediaPicture(places, { fetchJson: wikimediaJson, now: () => new Date() }, avoid),
    onApi: (api) => {
      listBadges = () => api.listBadges();
    },
  });

  port = await listen(server, settings.server.port, logger);
  await instanceFile.write({ pid: process.pid, port, sessionToken, version: Application.version });
  logger.info({ url: `http://${LoopbackHost}:${port}/` }, 'server listening');
  try {
    await pluginLink.listen(pluginLinkPort);
    logger.info({ port: pluginLinkPort }, 'plugin link listening');
  } catch (error) {
    logger.error(
      { error, port: pluginLinkPort },
      'plugin link port is taken; X-Plane cannot connect',
    );
  }

  await companion.startIfEnabled();
  const companionStatus = companion.status();
  if (companionStatus.error !== null) {
    logger.error({ error: companionStatus.error }, 'companion could not start');
  } else if (companionStatus.running) {
    logger.info({ urls: companionStatus.urls }, 'companion listening');
  }

  let stopping = false;
  const stop = async (reason: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    logger.info({ reason }, 'stopping');
    clearInterval(logbookTimer);
    // The flight in progress is ended and saved first: ending it updates the tray.
    flightService.connectionLost();
    await flightService.settled();
    tray.stop();
    await pluginLink.close();
    await companionServer.stop().catch(() => undefined);
    await server.close();
    sceneryFolders.close();
    airports.close();
    await instanceFile.removeIfOwnedBy(process.pid);
    logger.flush();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop('SIGINT'));
  process.on('SIGTERM', () => void stop('SIGTERM'));

  tray = createTray(platform, args, assets.trayHelper, logger, {
    onOpen: () => windows.openOrFocus(),
    onRecordingToggled: (enabled) => flightService.setEnabled(enabled),
    onQuit: () => void stop('quit from the tray'),
  });
  tray.setLabels(trayLabels(locales, settings.ui.language));

  if (settings.ui.openWindowOnStart && !args.has(CommandLineSwitch.noWindow)) {
    windows.openOrFocus();
  }

  // After the window: the first import takes a few seconds, later starts
  // only check that X-Plane's files are unchanged.
  void airports.refresh();
  void sceneryFolders.start().catch((error: unknown) => {
    logger.error({ err: error }, 'scenery folders could not be read');
  });
}

/**
 * Fills the X-Plane settings that can be found or made automatically: the
 * install folder from the installer's list, and the plugin link token.
 */
async function completeXPlaneSettings(
  settings: Settings,
  store: SettingsStore,
  lookup: InstallationLookup,
  logger: Logger,
): Promise<Settings> {
  let xplane = settings.xplane;
  if (xplane.installationPath === null) {
    const found = await discoverXPlaneInstallation(lookup);
    if (found !== undefined) {
      logger.info({ installationPath: found }, 'X-Plane 12 found');
      xplane = { ...xplane, installationPath: found };
    }
  }
  if (xplane.pluginLinkToken === null) {
    xplane = { ...xplane, pluginLinkToken: randomBytes(SessionTokenBytes).toString('hex') };
  }
  if (xplane === settings.xplane) return settings;
  const completed = { ...settings, xplane };
  await store.save(completed);
  return completed;
}

async function listen(server: HttpServer, preferredPort: number, logger: Logger): Promise<number> {
  try {
    await server.listen({ host: LoopbackHost, port: preferredPort });
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'EADDRINUSE')) throw error;
    logger.warn({ preferredPort }, 'preferred port is taken; using a free one');
    await server.listen({ host: LoopbackHost, port: AnyFreePort });
  }
  const address = server.server.address();
  if (address === null || typeof address === 'string') throw new Error('no TCP address');
  return address.port;
}

function createTray(
  platform: PlatformKind,
  args: ReadonlySet<string>,
  helperPath: string,
  logger: Logger,
  events: ConstructorParameters<typeof HelperProcessTrayIcon>[1],
): TrayIcon {
  if (platform !== PlatformKind.windows || args.has(CommandLineSwitch.noTray)) {
    return new NoTrayIcon();
  }
  if (!existsSync(helperPath)) {
    logger.warn(
      { helperPath },
      'tray helper missing (XTourTray.exe beside the program); running without a tray icon',
    );
    return new NoTrayIcon();
  }
  return new HelperProcessTrayIcon(helperPath, events, logger);
}

const TestTourKeys: Readonly<Record<TestPresetId, { name: CommonKey; description: CommonKey }>> = {
  [TestPresetId.alaska]: {
    name: CommonKey.generatorPresetAlaska,
    description: CommonKey.testTourAlaska,
  },
  [TestPresetId.alaskaFloats]: {
    name: CommonKey.generatorPresetAlaskaFloats,
    description: CommonKey.testTourAlaskaFloats,
  },
  [TestPresetId.ukraine]: {
    name: CommonKey.generatorPresetUkraine,
    description: CommonKey.testTourUkraine,
  },
  [TestPresetId.germany]: {
    name: CommonKey.generatorPresetGermany,
    description: CommonKey.testTourGermany,
  },
};

function testTourText(locales: LocaleStore, language: string, id: TestPresetId): TestTourText {
  const keys = TestTourKeys[id];
  return {
    name: locales.translate(language, I18nNamespace.common, keys.name),
    description: locales.translate(language, I18nNamespace.common, keys.description),
  };
}

function trayLabels(locales: LocaleStore, language: string) {
  const text = (key: string): string => locales.translate(language, I18nNamespace.common, key);
  return {
    open: text(CommonKey.trayOpen),
    recording: text(CommonKey.trayRecording),
    quit: text(CommonKey.trayQuit),
    tooltip: text(CommonKey.trayTooltip),
  };
}

main().catch((error: unknown) => {
  // Without a console the log is the only witness; before it is open, stderr.
  if (reportFatal) {
    reportFatal(error, 'start-up');
    return;
  }
  console.error(error);
  process.exit(FatalExitCode);
});
