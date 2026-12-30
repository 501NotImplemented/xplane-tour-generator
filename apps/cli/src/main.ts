#!/usr/bin/env node
/**
 * `xtg`, the headless command line (plan, section 15: `apps/cli`). In M4 it
 * runs the minimal MCP server over standard input and output:
 *
 *   npx tsx apps/cli/src/main.ts mcp
 *
 * It opens the airport database the application keeps (in the
 * application's data folder) and the tour library next to it; FMS plans go
 * to the X-Plane folder of the application's settings. Standard output
 * belongs to the MCP protocol: messages for people go to standard error.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  BadgeStore,
  type AirportSource,
  DatabaseAirportSource,
  FlightLibrary,
  GrandTourLibrary,
  SeriesLibrary,
  EventLibrary,
  AircraftProfileLibrary,
  AwardLibrary,
  TimetableLibrary,
  AirlineData,
  ScheduleData,
  httpFetchBytes,
  httpFetchJson,
  tafLookup,
  metarLookup,
  fieldFoodLookup,
  nearbyPlacesLookup,
  nearestSettlementLookup,
  shippedSights,
  folderFoodStore,
  folderTerrainStore,
  routeTerrainLookup,
  pacedElevation,
  oneAtATime,
  OverpassTimeoutMs,
  WikimediaUserAgent,
  TourApi,
  TourLibrary,
} from '@xtour/api';
import {
  Application,
  FlightFormat,
  FmsFormat,
  GrandTourFormat,
  lastLanding,
  pilotStatistics,
  SeriesFormat,
  TourFormat,
  flownRoutes,
  visitedAirports,
  type Island,
} from '@xtour/core';
import { AirportDatabase, NavdataService } from '@xtour/data';
import {
  detectPlatform,
  littleNavmapPlansFolder,
  littleNavmapSettingsFile,
  resolveAppDirectories,
  XPlaneLogbookReader,
} from '@xtour/platform';
import { CliCommand, ExportFolder, Usage } from './cli.constants';
import { createMcpServer } from './mcp-server';
import { parseCatalogArguments, runCatalogCommand } from './catalog-command';
import { parseImportToursArguments, runImportTours } from './import-tours-command';
import { parseGroupSeriesArguments, runGroupSeries } from './group-series-command';

/** process.argv holds the node binary and the script before the command. */
const FirstArgument = 2;
const DatabaseFileName = 'airports.sqlite';
/** Indent of the --report file. */
const ReportIndent = 2;
/** The application's settings, where it keeps X-Plane's folder. */
const SettingsFileName = 'settings.json';
/** The application's approach index (server FileName.approachIndex). */
const ApproachIndexFile = 'navdata-approaches.json';
/** Recorded flights read for the pilot's history (as the application does). */
const HistoryFlights = 500;
/** Every recorded flight counts for the badges, as in the application. */
const BadgeFlights = 100_000;
const IslandsFile = 'islands.json.gz';

/**
 * The islands the application ships (data/areas): extracted by the
 * installed application into its data folder, or in the repository.
 */
async function readIslands(dataFolder: string): Promise<readonly Island[]> {
  const candidates = [
    path.join(dataFolder, 'app', Application.version, 'areas', IslandsFile),
    path.resolve(import.meta.dirname, '..', '..', '..', 'data', 'areas', IslandsFile),
  ];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (file === undefined) return [];
  return (JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) as { islands: Island[] })
    .islands;
}
/** Overrides the folder from the settings. */
const XPlaneFolderVariable = 'XTOUR_XPLANE';

/** X-Plane's folder: from the environment, else from the application's settings. */
async function xplaneFolder(configDirectory: string): Promise<string | undefined> {
  const fromEnvironment = process.env[XPlaneFolderVariable];
  if (fromEnvironment) return fromEnvironment;
  try {
    const settings = JSON.parse(
      await readFile(path.join(configDirectory, SettingsFileName), 'utf8'),
    ) as { xplane?: { installationPath?: unknown } };
    const folder = settings.xplane?.installationPath;
    return typeof folder === 'string' ? folder : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `import-tours`. With `--data` everything is that folder's: its library
 * and its own airport database (`airports.sqlite`, a copy), so a trial
 * run never opens the application's database, which the running
 * application and its MCP servers hold. Without it, the tours go to the
 * application's library: close the application first.
 */
async function importTours(appData: string): Promise<number> {
  const parsed = parseImportToursArguments(process.argv.slice(FirstArgument + 1));
  if (parsed === undefined) {
    process.stderr.write(`${Usage}\n`);
    return 1;
  }
  const dataFolder = parsed.data ?? appData;
  const databaseFile = path.join(dataFolder, DatabaseFileName);
  if (!existsSync(databaseFile)) {
    process.stderr.write(
      `No airport database at ${databaseFile}. ` +
        (parsed.data === undefined
          ? 'Start the application once to build it.\n'
          : "Copy the application's airports.sqlite there (with the application closed).\n"),
    );
    return 1;
  }
  const database = AirportDatabase.open(databaseFile);
  try {
    const api = new TourApi({
      airports: new DatabaseAirportSource(database),
      tours: new TourLibrary(
        path.join(dataFolder, TourFormat.folder),
        `${Application.displayName} ${Application.version}`,
      ),
      grandTours: new GrandTourLibrary(path.join(dataFolder, GrandTourFormat.folder)),
    });
    const reports = await runImportTours(api, dataFolder, parsed, (text) =>
      process.stderr.write(text),
    );
    if (parsed.report !== undefined) {
      await writeFile(parsed.report, `${JSON.stringify(reports, null, ReportIndent)}\n`, 'utf8');
    }
    return 0;
  } finally {
    database.close();
  }
}

/**
 * `group-series`: the library's part series made into grand tours. It
 * reads and writes only the tour files; no airport database is opened.
 */
async function groupSeries(appData: string): Promise<number> {
  const parsed = parseGroupSeriesArguments(process.argv.slice(FirstArgument + 1));
  if (parsed === undefined) {
    process.stderr.write(`${Usage}\n`);
    return 1;
  }
  const dataFolder = parsed.data ?? appData;
  const tours = new TourLibrary(
    path.join(dataFolder, TourFormat.folder),
    `${Application.displayName} ${Application.version}`,
  );
  const grandTours = new GrandTourLibrary(path.join(dataFolder, GrandTourFormat.folder));
  const noAirports: AirportSource = {
    search: () => [],
    airport: () => undefined,
    generatorPool: () => [],
    ourAirportsSnapshot: () => null,
  };
  const api = new TourApi({ airports: noAirports, tours, grandTours });
  const result = await runGroupSeries({ api, tours, grandTours }, parsed, (text) =>
    process.stderr.write(text),
  );
  return result.failed.length === 0 ? 0 : 1;
}

async function main(): Promise<number> {
  const command = process.argv[FirstArgument] ?? CliCommand.help;
  if (command === CliCommand.catalog) {
    const parsed = parseCatalogArguments(process.argv.slice(FirstArgument + 1));
    if (parsed === undefined) {
      process.stderr.write(`${Usage}
`);
      return 1;
    }
    return runCatalogCommand({
      ...parsed,
      now: new Date(),
      write: (text) => process.stdout.write(text),
    });
  }
  if (command === CliCommand.importTours) {
    const directories = resolveAppDirectories({
      platform: detectPlatform(),
      homeDirectory: os.homedir(),
      env: process.env,
    });
    return importTours(directories.data);
  }
  if (command === CliCommand.groupSeries) {
    const directories = resolveAppDirectories({
      platform: detectPlatform(),
      homeDirectory: os.homedir(),
      env: process.env,
    });
    return groupSeries(directories.data);
  }
  if (command !== CliCommand.mcp) {
    process.stderr.write(`${Usage}\n`);
    return command === CliCommand.help ? 0 : 1;
  }
  const platform = detectPlatform();
  const directories = resolveAppDirectories({
    platform,
    homeDirectory: os.homedir(),
    env: process.env,
  });
  const databaseFile = path.join(directories.data, DatabaseFileName);
  if (!existsSync(databaseFile)) {
    process.stderr.write(
      `No airport database at ${databaseFile}. Start the application once to build it.\n`,
    );
    return 1;
  }
  const database = AirportDatabase.open(databaseFile);
  const xplane = await xplaneFolder(directories.config);
  const logbook = new XPlaneLogbookReader(() => xplane ?? null);
  const flights = new FlightLibrary(path.join(directories.data, FlightFormat.folder));
  const airports = new DatabaseAirportSource(database);
  const api = new TourApi({
    airports,
    tours: new TourLibrary(
      path.join(directories.data, TourFormat.folder),
      `${Application.displayName} ${Application.version}`,
    ),
    grandTours: new GrandTourLibrary(path.join(directories.data, GrandTourFormat.folder)),
    series: new SeriesLibrary(path.join(directories.data, SeriesFormat.folder)),
    ownEvents: new EventLibrary(directories.data),
    aircraftProfiles: new AircraftProfileLibrary(directories.data),
    awards: new AwardLibrary(directories.data),
    timetables: new TimetableLibrary(directories.data),
    airlineData: new AirlineData(
      path.join(directories.data, 'airlines'),
      httpFetchBytes(WikimediaUserAgent),
    ),
    scheduleData: new ScheduleData(path.join(directories.data, 'airlines', 'schedules')),
    fmsFolder: () => (xplane ? path.join(xplane, ...FmsFormat.folder) : undefined),
    // The index the application keeps is read, or made once per AIRAC cycle.
    navdata: new NavdataService({
      xplaneRoot: () => xplane ?? null,
      indexFile: path.join(directories.data, ApproachIndexFile),
      logger: { info: () => undefined, warn: () => undefined },
    }),
    tafs: tafLookup(httpFetchJson()),
    metars: metarLookup(httpFetchJson()),
    nearbyPlaces: nearbyPlacesLookup(httpFetchJson(WikimediaUserAgent)),
    nearestSettlement: nearestSettlementLookup(httpFetchJson(WikimediaUserAgent)),
    fieldFood: fieldFoodLookup({
      fetchJson: httpFetchJson(WikimediaUserAgent, OverpassTimeoutMs),
      store: folderFoodStore(path.join(directories.data, 'food')),
    }),
    // The application's own folder: ground it has looked up is not asked for again.
    legTerrain: routeTerrainLookup({
      fetchJson: oneAtATime(pacedElevation(httpFetchJson(WikimediaUserAgent))),
      store: folderTerrainStore(path.join(directories.data, 'terrain')),
    }),
    pilotStatistics: async () =>
      pilotStatistics((await logbook.read()).entries, await flights.list(HistoryFlights), (ident) =>
        airports.airport(ident),
      ),
    logbookEntries: async () => (await logbook.read()).entries,
    badges: new BadgeStore(directories.data),
    flightHistory: async () => ({
      entries: (await logbook.read()).entries,
      flights: await flights.list(BadgeFlights),
      record: (id) => flights.get(id),
    }),
    islands: () => readIslands(directories.data),
    sights: shippedSights([
      path.join(directories.data, 'app', Application.version, 'areas'),
      path.resolve(import.meta.dirname, '..', '..', '..', 'data', 'areas'),
    ]),
    pilotHistory: async () => {
      const entries = (await logbook.read()).entries;
      const recorded = await flights.list(HistoryFlights);
      return {
        visited: visitedAirports(entries, recorded),
        lastLanding: lastLanding(entries, recorded),
        logbookFlights: entries.length,
        flown: flownRoutes(entries, recorded),
      };
    },
    littleNavmapFolder: async () => {
      const environment = { platform, homeDirectory: os.homedir(), env: process.env };
      const settingsText = await readFile(littleNavmapSettingsFile(environment), 'utf8').catch(
        () => undefined,
      );
      return littleNavmapPlansFolder(environment, settingsText);
    },
  });
  const server = createMcpServer(api, { exportFolder: path.join(directories.data, ExportFolder) });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`xtg: MCP server ready (${databaseFile})\n`);
  return new Promise<number>((resolve) => {
    server.server.onclose = () => {
      database.close();
      resolve(0);
    };
  });
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
    process.exitCode = 1;
  },
);
