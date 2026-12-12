/**
 * The application's view of X-Plane: where it is installed, whether the
 * companion plugin is there, and what the plugin last reported.
 *
 * On start the X-Plane folder comes from the settings or, when not set yet,
 * from the installer's list of installs. If the plugin folder exists, its
 * connection.json is (re)written with the link port and token, so the plugin
 * finds the application after every change of either. Installing the plugin
 * itself, after the user confirms in the UI, is plugin-installer.ts (M6).
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PluginInstallState, XPlaneAircraft, XPlaneLinkStatus } from '@xtour/core';
import type { PlatformKind } from '@xtour/platform';
import {
  PluginProtocolVersion,
  XPlaneMarkerFile,
  installListPath,
  parseInstallList,
  pluginPaths,
  type AircraftMessage,
  type TelemetryMessage,
} from '@xtour/xplane';
import type { Logger } from '../logging';
import { JsonIndentation } from '../server.constants';

export interface InstallationLookup {
  readonly platform: PlatformKind;
  readonly homeDirectory: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

/** The first install from the installer's list that really is X-Plane 12. */
export async function discoverXPlaneInstallation(
  lookup: InstallationLookup,
): Promise<string | undefined> {
  let text: string;
  try {
    text = await readFile(installListPath(lookup), 'utf8');
  } catch {
    return undefined;
  }
  return parseInstallList(text)
    .map((folder) => path.normalize(folder))
    .find((folder) => existsSync(path.join(folder, XPlaneMarkerFile)));
}

export interface ConnectionFileContent {
  readonly port: number;
  readonly token: string;
  readonly protocol: number;
}

/** Writes connection.json when the plugin is installed; returns whether it is. */
export async function writePluginConnectionFile(
  xplaneRoot: string,
  platform: PlatformKind,
  content: Omit<ConnectionFileContent, 'protocol'>,
  logger: Logger,
): Promise<boolean> {
  const paths = pluginPaths(xplaneRoot, platform);
  if (!existsSync(paths.folder)) {
    logger.info({ folder: paths.folder }, 'plugin not installed in X-Plane');
    return false;
  }
  const file: ConnectionFileContent = { ...content, protocol: PluginProtocolVersion };
  await writeFile(paths.connectionFile, JSON.stringify(file, null, JsonIndentation), 'utf8');
  logger.info({ file: paths.connectionFile }, 'plugin connection file written');
  return true;
}

const NoPluginState: PluginInstallState = {
  installedVersion: null,
  bundledVersion: null,
  updateAvailable: false,
};

/** Collects what the UI shows about the simulator link. */
export class XPlaneStatusTracker {
  private lastTelemetry: TelemetryMessage | undefined;
  private aircraft: XPlaneAircraft | undefined;
  private refusal: string | undefined;
  private plugin: PluginInstallState = NoPluginState;

  constructor(
    private installationPath: string | null,
    private pluginInstalled: boolean,
    private readonly connectedPlugin: () =>
      { pluginVersion: string; xplaneVersion: number } | undefined,
  ) {}

  recordTelemetry(sample: TelemetryMessage): void {
    this.lastTelemetry = sample;
  }

  recordAircraft(aircraft: AircraftMessage): void {
    const { icao, tailNumber, relativePath, maxWeightKg } = aircraft;
    this.aircraft = { icao, tailNumber, relativePath, maxWeightKg };
  }

  recordRefusal(reason: string): void {
    this.refusal = reason;
  }

  /** Another X-Plane folder is in use; whether the plugin is in it. */
  recordInstallation(installationPath: string | null, pluginInstalled: boolean): void {
    this.installationPath = installationPath;
    this.pluginInstalled = pluginInstalled;
  }

  recordPlugin(installed: boolean, state: PluginInstallState): void {
    this.pluginInstalled = installed;
    this.plugin = state;
  }

  /** Called on every connection change: what belonged to the last plugin goes. */
  connectionChanged(): void {
    if (this.connectedPlugin() === undefined) {
      this.lastTelemetry = undefined;
      this.aircraft = undefined;
    } else {
      this.refusal = undefined;
    }
  }

  get isPluginInstalled(): boolean {
    return this.pluginInstalled;
  }

  status(): XPlaneLinkStatus {
    const plugin = this.connectedPlugin();
    const telemetry = plugin && this.lastTelemetry ? withoutType(this.lastTelemetry) : null;
    return {
      installationPath: this.installationPath,
      pluginInstalled: this.pluginInstalled,
      plugin: this.plugin,
      connected: plugin !== undefined,
      pluginVersion: plugin?.pluginVersion ?? null,
      xplaneVersion: plugin?.xplaneVersion ?? null,
      lastTelemetry: telemetry,
      aircraft: plugin ? (this.aircraft ?? null) : null,
      refusal: this.refusal ?? null,
    };
  }
}

function withoutType(sample: TelemetryMessage): Record<string, number> {
  return Object.fromEntries(
    Object.entries(sample).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number',
    ),
  );
}
