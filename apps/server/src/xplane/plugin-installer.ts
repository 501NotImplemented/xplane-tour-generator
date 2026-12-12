/**
 * Installing and updating the companion plugin from the application (M6,
 * plan, section 11).
 *
 * The application carries the plugin as the build lays it out: a folder with
 * `plugin.json` (version, protocol) and `<platform>/XTourGenerator.xpl`.
 * Installing copies this platform's binary into
 * `X-Plane 12/Resources/plugins/XTourGenerator/` and then `plugin.json`, so
 * the installed version can be read later without X-Plane running. Plugins
 * installed before M6 have no `plugin.json`; their version is unknown, and
 * an update is offered.
 *
 * The binary is written to a temporary file in the target folder and renamed
 * over the old one, so X-Plane never sees half a file. While X-Plane runs,
 * Windows keeps the loaded `.xpl` locked: the rename fails, the temporary
 * file is removed, and the caller is told to quit X-Plane. Only the plugin's
 * own folder is ever written to; the user confirms in the UI first.
 */
import { randomUUID } from 'node:crypto';
import { access, copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PluginInstallState } from '@xtour/core';
import { compareVersions } from '@xtour/api';
import type { PlatformKind } from '@xtour/platform';
import {
  PluginManifestSchema,
  bundledPluginPaths,
  pluginPaths,
  type PluginManifest,
} from '@xtour/xplane';
import type { Logger } from '../logging';
import { JsonIndentation } from '../server.constants';

const LockedCodes = new Set(['EPERM', 'EBUSY', 'EACCES']);

export const PluginInstallErrorCode = {
  noXPlane: 'no-xplane',
  noBundle: 'no-bundle',
  xplaneRunning: 'xplane-running',
  locked: 'locked',
} as const;
export type PluginInstallErrorCode =
  (typeof PluginInstallErrorCode)[keyof typeof PluginInstallErrorCode];

export class PluginInstallError extends Error {
  constructor(
    readonly code: PluginInstallErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PluginInstallError';
  }
}

/** plugin.json in a folder, or undefined when it is missing or not valid. */
export async function readPluginManifest(file: string): Promise<PluginManifest | undefined> {
  try {
    const parsed = PluginManifestSchema.safeParse(JSON.parse(await readFile(file, 'utf8')));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export interface PluginInstallerOptions {
  /** The plugin folder the application carries (see AssetPaths.plugin). */
  readonly bundleFolder: string;
  /** The X-Plane folder in use; it can change while the application runs. */
  readonly xplaneRoot: () => string | null;
  readonly platform: PlatformKind;
  readonly logger: Logger;
}

export class PluginInstaller {
  constructor(private readonly options: PluginInstallerOptions) {}

  private get bundle() {
    return bundledPluginPaths(this.options.bundleFolder, this.options.platform);
  }

  /** What is installed against what could be. */
  async state(installed: boolean): Promise<PluginInstallState> {
    const bundled = await this.bundledManifest();
    const { platform } = this.options;
    const xplaneRoot = this.options.xplaneRoot();
    const present =
      installed && xplaneRoot !== null
        ? await readPluginManifest(pluginPaths(xplaneRoot, platform).manifestFile)
        : undefined;
    const installedVersion = present?.version ?? null;
    const bundledVersion = bundled?.version ?? null;
    return {
      installedVersion,
      bundledVersion,
      updateAvailable:
        installed &&
        bundledVersion !== null &&
        (installedVersion === null || compareVersions(bundledVersion, installedVersion) > 0),
    };
  }

  /**
   * Copies the bundled plugin into X-Plane. `xplaneRunning`: the plugin is
   * connected, so X-Plane has it loaded; refused before touching any file.
   */
  async install(xplaneRunning: boolean): Promise<PluginManifest> {
    const { platform, logger } = this.options;
    const xplaneRoot = this.options.xplaneRoot();
    if (xplaneRoot === null) {
      throw new PluginInstallError(
        PluginInstallErrorCode.noXPlane,
        'The X-Plane folder is not known.',
      );
    }
    const manifest = await this.bundledManifest();
    if (manifest === undefined) {
      throw new PluginInstallError(
        PluginInstallErrorCode.noBundle,
        'This build of the application carries no plugin.',
      );
    }
    if (xplaneRunning) {
      throw new PluginInstallError(
        PluginInstallErrorCode.xplaneRunning,
        'X-Plane is running with the plugin loaded. Quit X-Plane, then install again.',
      );
    }
    const target = pluginPaths(xplaneRoot, platform);
    await mkdir(path.dirname(target.binary), { recursive: true });
    const temporary = `${target.binary}.${randomUUID()}.tmp`;
    await copyFile(this.bundle.binary, temporary);
    try {
      await rename(temporary, target.binary);
    } catch (error) {
      await rm(temporary, { force: true });
      if (LockedCodes.has((error as NodeJS.ErrnoException).code ?? '')) {
        throw new PluginInstallError(
          PluginInstallErrorCode.locked,
          'The plugin file is in use. Quit X-Plane, then install again.',
        );
      }
      throw error;
    }
    const manifestTemporary = `${target.manifestFile}.${randomUUID()}.tmp`;
    await writeJson(manifestTemporary, manifest);
    await rename(manifestTemporary, target.manifestFile);
    logger.info({ folder: target.folder, version: manifest.version }, 'plugin installed');
    return manifest;
  }

  private async bundledManifest(): Promise<PluginManifest | undefined> {
    const manifest = await readPluginManifest(this.bundle.manifestFile);
    if (manifest === undefined) return undefined;
    try {
      await access(this.bundle.binary);
    } catch {
      return undefined;
    }
    return manifest;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await writeFile(file, `${JSON.stringify(value, null, JsonIndentation)}\n`, 'utf8');
}
