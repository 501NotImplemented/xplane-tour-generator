/**
 * Where the application keeps its files on each operating system.
 *
 * Configuration (settings the user edits) and data (database, logs, extracted
 * assets, user locales) follow each platform's convention:
 *
 * - Windows: settings in `%APPDATA%` (roaming), data in `%LOCALAPPDATA%`.
 * - Linux: the XDG base directories, with their documented fallbacks.
 * - macOS: everything under `~/Library/Application Support`.
 *
 * The function is pure: the environment and home folder are parameters, so the
 * rules for all three platforms are tested on any machine.
 */
import path from 'node:path';
import { Application } from '@xtour/core';
import { PlatformKind } from './platform';

export interface AppDirectories {
  /** Settings file and other user-edited configuration. */
  readonly config: string;
  /** Database, instance file, extracted assets. */
  readonly data: string;
  readonly logs: string;
  /** User locale folders that add or override translations (plan, section 19). */
  readonly locales: string;
  /** The separate browser profile of the UI window. */
  readonly browserProfile: string;
}

export interface DirectoryEnvironment {
  readonly platform: PlatformKind;
  readonly homeDirectory: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export const AppSubdirectory = {
  logs: 'logs',
  locales: 'locales',
  browserProfile: 'browser-profile',
} as const;

export function resolveAppDirectories(environment: DirectoryEnvironment): AppDirectories {
  const { config, data } = baseDirectories(environment);
  const pathApi = environment.platform === PlatformKind.windows ? path.win32 : path.posix;
  return {
    config,
    data,
    logs: pathApi.join(data, AppSubdirectory.logs),
    locales: pathApi.join(data, AppSubdirectory.locales),
    browserProfile: pathApi.join(data, AppSubdirectory.browserProfile),
  };
}

function baseDirectories({ platform, homeDirectory, env }: DirectoryEnvironment): {
  config: string;
  data: string;
} {
  switch (platform) {
    case PlatformKind.windows: {
      const roaming = env['APPDATA'] ?? path.win32.join(homeDirectory, 'AppData', 'Roaming');
      const local = env['LOCALAPPDATA'] ?? path.win32.join(homeDirectory, 'AppData', 'Local');
      return {
        config: path.win32.join(roaming, Application.id),
        data: path.win32.join(local, Application.id),
      };
    }
    case PlatformKind.linux: {
      const configHome = env['XDG_CONFIG_HOME'] ?? path.posix.join(homeDirectory, '.config');
      const dataHome = env['XDG_DATA_HOME'] ?? path.posix.join(homeDirectory, '.local', 'share');
      return {
        config: path.posix.join(configHome, Application.idLowerCase),
        data: path.posix.join(dataHome, Application.idLowerCase),
      };
    }
    case PlatformKind.macos: {
      const support = path.posix.join(homeDirectory, 'Library', 'Application Support');
      const root = path.posix.join(support, Application.id);
      return { config: root, data: root };
    }
  }
}
