/**
 * The link between the X-Plane plugin and the local server (plan, section 11).
 *
 * Transport (decided in the M0 prototype): **newline-delimited JSON over a
 * plain TCP connection** to 127.0.0.1. One JSON object per line; JSON never
 * contains a raw newline, so framing needs no length prefix, and the C++ side
 * needs no WebSocket library. The plugin is the client and reconnects on its
 * own, so X-Plane and the application can start in any order.
 *
 * The C++ plugin keeps the same values as `constexpr` in
 * `apps/xplane-plugin/src/protocol.h`; a test compares the two files, so the
 * plugin and the server cannot disagree (plan, section 26).
 */

/**
 * Bumped on any incompatible change of the messages below.
 * 2 (M6): aircraft message, server commands and their results, more telemetry.
 * 3 (M8): init-flight; commands run before the flight model, where X-Plane
 * allows a new flight to start.
 * Still 3 with the companion window's messages: they only add to it; a
 * plugin without the window never sends companion-request. Still 3 with
 * the badges' telemetry (G, the sun, the weather, failures; the aircraft's
 * engines and gear): fields an older plugin leaves out are optional.
 */
export const PluginProtocolVersion = 3;

/** Default TCP port of the plugin link; configurable in the settings. */
export const DefaultPluginLinkPort = 47616;

/** A line longer than this is a protocol violation, not a message. */
export const MaxPluginMessageBytes = 65536;

/** The plugin must say hello this soon after connecting. */
export const PluginHelloTimeoutMs = 5000;

export const PluginMessageType = {
  /** plugin → server: first message, identifies the plugin and authenticates. */
  hello: 'hello',
  /** server → plugin: the hello was accepted. */
  welcome: 'welcome',
  /** server → plugin: the hello was refused; the server closes the connection. */
  rejected: 'rejected',
  /** plugin → server: one sample of the aircraft state. */
  telemetry: 'telemetry',
  /** plugin → server: a simulator message such as aircraft loaded. */
  simEvent: 'sim-event',
  /** plugin → server: the user's aircraft; after welcome and when it changes. */
  aircraft: 'aircraft',
  /** server → plugin: do something in the simulator; answered by command-result. */
  command: 'command',
  /** plugin → server: the outcome of one command, by its id. */
  commandResult: 'command-result',
  /** plugin → server: the companion window is open; send what it shows. */
  companionRequest: 'companion-request',
  /** server → plugin: the companion window's text, in the UI language. */
  companion: 'companion',
} as const;
export type PluginMessageType = (typeof PluginMessageType)[keyof typeof PluginMessageType];

/** Simulator messages the plugin forwards (XPLM_MSG_* in XPLMPlugin.h). */
export const SimEventKind = {
  planeCrashed: 'plane-crashed',
  planeLoaded: 'plane-loaded',
  airportLoaded: 'airport-loaded',
  planeUnloaded: 'plane-unloaded',
  liveryLoaded: 'livery-loaded',
} as const;
export type SimEventKind = (typeof SimEventKind)[keyof typeof SimEventKind];

/** What the server can ask the plugin to do. */
export const PluginCommandKind = {
  /** Which of the given idents X-Plane's navigation data knows as airports. */
  findAirports: 'find-airports',
  /** Load a flight plan (FMS v11 text) into the pilot's FMS/GPS. */
  loadFlightPlan: 'load-flight-plan',
  /** Start a new flight (XPLMInitFlight), then load the leg's flight plan. */
  initFlight: 'init-flight',
} as const;
export type PluginCommandKind = (typeof PluginCommandKind)[keyof typeof PluginCommandKind];

/** How the companion window draws a line. */
export const CompanionLineStyle = {
  heading: 'heading',
  text: 'text',
  muted: 'muted',
  warn: 'warn',
  ok: 'ok',
} as const;
export type CompanionLineStyle = (typeof CompanionLineStyle)[keyof typeof CompanionLineStyle];

/** The companion window takes at most this many lines of this many characters. */
export const MaxCompanionLines = 80;
export const MaxCompanionLineLength = 300;

/** A command not answered this soon has failed. */
export const PluginCommandTimeoutMs = 5000;
/** At most this many idents per find-airports command. */
export const MaxFindAirportsIdents = 64;
/** Flight plans longer than this are not sent (well below the line limit). */
export const MaxFlightPlanBytes = 32768;
/** A flight description longer than this is not sent. */
export const MaxFlightDescriptionBytes = 8192;
/** X-Plane answers init-flight after loading the aircraft and the airport. */
export const InitFlightTimeoutMs = 120_000;

/** The file the application writes next to the plugin: where and how to connect. */
export const PluginConnectionFileName = 'connection.json';

/** The plugin folder inside `X-Plane 12/Resources/plugins/` (plan, section 11). */
export const PluginFolderName = 'XTourGenerator';
export const PluginBinaryName = 'XTourGenerator.xpl';
/**
 * Written next to the plugin binaries by the build and by the installer: the
 * plugin's version and protocol, readable while X-Plane is not running.
 */
export const PluginManifestFileName = 'plugin.json';
export const PluginPlatformFolder = {
  windows: 'win_x64',
  linux: 'lin_x64',
  macos: 'mac_x64',
} as const;
