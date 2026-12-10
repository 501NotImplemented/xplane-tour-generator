/**
 * Where Little Navmap keeps flight plans, and handing a plan to it.
 *
 * Little Navmap remembers the folder it last saved or opened a plan in
 * (`LnmPlnFileDialogDir` in `ABarthel/little_navmap.ini`, below the
 * roaming settings on Windows and `~/.config` on Linux). Without it, plans
 * go where Little Navmap puts them by default:
 * `<Documents>/Little Navmap Files/Flight Plans`.
 *
 * A plan is opened by the operating system's handler for `.lnmpln` files,
 * which Little Navmap's installer registers.
 */
import path from 'node:path';
import { LnmplnFormat } from '@xtour/core';
import { PlatformKind } from './platform';
import { launchDetached, type UiWindowLaunch } from './ui-window';
import type { DirectoryEnvironment } from './app-directories';

export const LittleNavmapFiles = {
  settingsFolder: 'ABarthel',
  settingsFile: 'little_navmap.ini',
  plansFolderKey: 'LnmPlnFileDialogDir',
  performanceSection: 'AircraftPerformance',
  performanceKey: 'Filename',
  documents: 'Documents',
} as const;

/** Little Navmap's settings file, whether or not it exists. */
export function littleNavmapSettingsFile({
  platform,
  homeDirectory,
  env,
}: DirectoryEnvironment): string {
  if (platform === PlatformKind.windows) {
    const roaming = env['APPDATA'] ?? path.win32.join(homeDirectory, 'AppData', 'Roaming');
    return path.win32.join(
      roaming,
      LittleNavmapFiles.settingsFolder,
      LittleNavmapFiles.settingsFile,
    );
  }
  const configHome = env['XDG_CONFIG_HOME'] ?? path.posix.join(homeDirectory, '.config');
  return path.posix.join(
    configHome,
    LittleNavmapFiles.settingsFolder,
    LittleNavmapFiles.settingsFile,
  );
}

/**
 * The folder for plans: the one Little Navmap last used (from the text of
 * its settings file, if there is one), else its default folder.
 */
export function littleNavmapPlansFolder(
  environment: DirectoryEnvironment,
  settingsText: string | undefined,
): string {
  const line = settingsText
    ?.split(/\r?\n/)
    .find((entry) => entry.startsWith(`${LittleNavmapFiles.plansFolderKey}=`));
  const remembered = line?.slice(LittleNavmapFiles.plansFolderKey.length + 1).trim();
  const pathApi = environment.platform === PlatformKind.windows ? path.win32 : path.posix;
  if (remembered !== undefined && remembered !== '') return pathApi.normalize(remembered);
  return pathApi.join(
    environment.homeDirectory,
    LittleNavmapFiles.documents,
    ...LnmplnFormat.folder,
  );
}

/**
 * The performance file Little Navmap has open (`Filename` under
 * `[AircraftPerformance]` in its settings); undefined when none is named.
 */
export function littleNavmapPerformanceFile(settingsText: string | undefined): string | undefined {
  let inSection = false;
  for (const line of settingsText?.split(/\r?\n/) ?? []) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inSection = trimmed === `[${LittleNavmapFiles.performanceSection}]`;
      continue;
    }
    if (inSection && trimmed.startsWith(`${LittleNavmapFiles.performanceKey}=`)) {
      const file = trimmed.slice(LittleNavmapFiles.performanceKey.length + 1).trim();
      return file === '' ? undefined : file;
    }
  }
  return undefined;
}

/** How a file is opened with its default application. */
export function openFileLaunch(platform: PlatformKind, file: string): UiWindowLaunch {
  switch (platform) {
    case PlatformKind.windows:
      return { command: 'explorer.exe', args: [file], appMode: false };
    case PlatformKind.linux:
      return { command: 'xdg-open', args: [file], appMode: false };
    case PlatformKind.macos:
      return { command: 'open', args: [file], appMode: false };
  }
}

/** Opens a file with its default application (a plan: in Little Navmap). */
export function openFile(platform: PlatformKind, file: string): void {
  launchDetached(openFileLaunch(platform, file));
}
