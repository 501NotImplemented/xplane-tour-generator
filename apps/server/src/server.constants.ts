/**
 * Named values of the local server. Thresholds a user may want to change live
 * in the settings file instead (see `settings.ts`).
 */

/** The server only ever listens on the loopback interface (plan, section 15). */
export const LoopbackHost = '127.0.0.1';
export const LoopbackHostNames = ['127.0.0.1', 'localhost'] as const;

/** Preferred port; when it is taken the server falls back to any free port. */
export const DefaultServerPort = 47615;
/** The companion page's port, on every network interface, only while it is on. */
export const DefaultCompanionPort = 47617;
/** Every network interface: the companion is for a tablet on the home network. */
export const AllInterfacesHost = '0.0.0.0';
export const AnyFreePort = 0;
export const HighestPort = 65535;

export const SessionTokenBytes = 32;

/** How long a second start waits for the running instance to answer. */
export const InstanceHandoffTimeoutMs = 1500;

/** Interval of the keep-alive comment on the event stream. */
export const EventStreamKeepAliveMs = 15000;

export const MillisecondsPerSecond = 1000;

/** How often X-Plane's logbook is checked for new lines (only its size and time are read). */
export const LogbookPollMs = 30_000;

export const FileName = {
  settings: 'settings.json',
  instance: 'instance.json',
  serverLog: 'server.log',
  airportDatabase: 'airports.sqlite',
  /** Which test tours were added to the library already. */
  testTours: 'test-tours.json',
  /** Which built-in grand tours were added to the library already. */
  builtInGrandTours: 'built-in-grand-tours.json',
  /** Which World VFR tours were added to the library already. */
  builtInWorldTours: 'built-in-world-tours.json',
  /** Folder for a snapshot fetched by Update from OurAirports. */
  ourAirportsDownload: 'ourairports',
  /** Sights found along legs (Wikidata), one file per leg and language. */
  sights: 'sights',
  food: 'food',
  terrain: 'terrain',
  /** openAIP reporting points, one file per country. */
  reportingPoints: 'reporting-points',
  airspaces: 'airspaces',
  catalogs: 'catalogs',
  /** Airports with an instrument approach in X-Plane's CIFP, by AIRAC cycle. */
  approachIndex: 'navdata-approaches.json',
} as const;

export const JsonIndentation = 2;

/** HTTP status codes used by the server. */
export const HttpStatus = {
  ok: 200,
  accepted: 202,
  noContent: 204,
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  payloadTooLarge: 413,
  misdirectedRequest: 421,
  unprocessable: 422,
  badGateway: 502,
  serviceUnavailable: 503,
} as const;

/** Command-line switches of the executable. */
export const CommandLineSwitch = {
  /** Do not open the UI window on start (development, tests). */
  noWindow: '--no-window',
  /** Do not start the tray icon (development, tests). */
  noTray: '--no-tray',
  /** Also log to standard output (development). */
  logToConsole: '--log-to-console',
} as const;

/** process.argv holds the node binary and the script before user arguments. */
export const FirstUserArgumentIndex = 2;

/** A Wikidata query over a dense box can take tens of seconds. */
export const SparqlTimeoutMs = 30_000;
