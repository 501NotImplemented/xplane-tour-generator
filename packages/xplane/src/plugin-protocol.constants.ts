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

/** Bumped on any incompatible change of the messages below. */
export const PluginProtocolVersion = 1;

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

/** The file the application writes next to the plugin: where and how to connect. */
export const PluginConnectionFileName = 'connection.json';

/** The plugin folder inside `X-Plane 12/Resources/plugins/` (plan, section 11). */
export const PluginFolderName = 'XTourGenerator';
export const PluginBinaryName = 'XTourGenerator.xpl';
export const PluginPlatformFolder = {
  windows: 'win_x64',
  linux: 'lin_x64',
  macos: 'mac_x64',
} as const;
