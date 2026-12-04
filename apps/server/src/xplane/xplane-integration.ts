/**
 * The application's view of X-Plane: where it is installed, whether the
 * companion plugin is there, and what the plugin last reported.
 *
 * On start the X-Plane folder comes from the settings or, when not set yet,
 * from the installer's list of installs. If the plugin folder exists, its
 * connection.json is (re)written with the link port and token, so the plugin
 * finds the application after every change of either. Installing the plugin
 * itself from the UI, after the user confirms, is milestone M6; until then
 * `npm run plugin:install` copies a local build.
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { XPlaneLinkStatus } from '@xtour/core';
import type { PlatformKind } from '@xtour/platform';
import {
  PluginProtocolVersion,
  XPlaneMarkerFile,
  installListPath,
  parseInstallList,
  pluginPaths,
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

/** Collects what the UI shows about the simulator link. */
export class XPlaneStatusTracker {
  private lastTelemetry: TelemetryMessage | undefined;

  constructor(
    private readonly installationPath: string | null,
    private readonly pluginInstalled: boolean,
    private readonly connectedPlugin: () =>
      { pluginVersion: string; xplaneVersion: number } | undefined,
  ) {}

  recordTelemetry(sample: TelemetryMessage): void {
    this.lastTelemetry = sample;
  }

  forgetTelemetry(): void {
    this.lastTelemetry = undefined;
  }

  status(): XPlaneLinkStatus {
    const plugin = this.connectedPlugin();
    const telemetry = plugin && this.lastTelemetry ? withoutType(this.lastTelemetry) : null;
    return {
      installationPath: this.installationPath,
      pluginInstalled: this.pluginInstalled,
      connected: plugin !== undefined,
      pluginVersion: plugin?.pluginVersion ?? null,
      xplaneVersion: plugin?.xplaneVersion ?? null,
      lastTelemetry: telemetry,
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
