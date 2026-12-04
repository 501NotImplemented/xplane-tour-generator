/**
 * Finding X-Plane 12 on this computer and the places the plugin lives in it.
 *
 * The X-Plane installer records every install it made in a text file, one
 * folder per line: `%LOCALAPPDATA%\x-plane_install_12.txt` on Windows,
 * `~/.x-plane/x-plane_install_12.txt` on Linux. That list is the starting
 * point; the user can always choose the folder by hand (plan, section 2).
 */
import path from 'node:path';
import { PlatformKind } from '@xtour/platform';
import {
  PluginBinaryName,
  PluginConnectionFileName,
  PluginFolderName,
  PluginPlatformFolder,
} from './plugin-protocol.constants';

export const XPlaneInstallListFileName = 'x-plane_install_12.txt';

/** A folder is an X-Plane 12 install when it holds this file. */
export const XPlaneMarkerFile = path.join('Resources', 'plugins', 'DataRefs.txt');

export interface InstallListLocation {
  readonly platform: PlatformKind;
  readonly homeDirectory: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

export function installListPath({ platform, homeDirectory, env }: InstallListLocation): string {
  switch (platform) {
    case PlatformKind.windows:
      return path.win32.join(
        env['LOCALAPPDATA'] ?? path.win32.join(homeDirectory, 'AppData', 'Local'),
        XPlaneInstallListFileName,
      );
    case PlatformKind.linux:
      return path.posix.join(homeDirectory, '.x-plane', XPlaneInstallListFileName);
    case PlatformKind.macos:
      return path.posix.join(homeDirectory, 'Library', 'Preferences', XPlaneInstallListFileName);
  }
}

/** The folders listed in the installer's file, trailing separators removed. */
export function parseInstallList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/[\\/]+$/, ''))
    .filter((line) => line.length > 0);
}

export interface PluginPaths {
  readonly folder: string;
  readonly binary: string;
  readonly connectionFile: string;
}

export function pluginPaths(xplaneRoot: string, platform: PlatformKind): PluginPaths {
  const folder = path.join(xplaneRoot, 'Resources', 'plugins', PluginFolderName);
  return {
    folder,
    binary: path.join(folder, PluginPlatformFolder[platform], PluginBinaryName),
    connectionFile: path.join(folder, PluginConnectionFileName),
  };
}
