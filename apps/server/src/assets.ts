/**
 * Where the server finds the files it ships with: the built UI, the built-in
 * locales, the tray helper, the OurAirports snapshot, the area outlines and
 * the X-Plane plugin.
 *
 * The same server code runs in three shapes, and each keeps those files in a
 * different place:
 *
 * - **development** (`tsx src/main.ts`): straight from the repository;
 * - **bundle** (`node dist/server.cjs`): next to the bundle in `dist/`;
 * - **single executable** (the `.exe`): embedded as SEA assets. They are
 *   extracted once per version into the data folder, after which the layout
 *   is the same as the bundle's, so everything downstream reads plain files.
 *   The tray helper is the exception: it ships beside the executable, as a
 *   program that writes another program to disk and starts it hidden looks
 *   like malware to antivirus behaviour checks (ESET's Win32/Beh).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sea from 'node:sea';
import { Application } from '@xtour/core';

/** Layout of `dist/` and of the extracted assets; the build scripts use the same names. */
export const AssetLayout = {
  web: 'web',
  locales: 'locales',
  trayHelper: path.join('tray', 'XTourTray.exe'),
  /** The tray helper of the single executable: the file beside it. */
  trayHelperBeside: 'XTourTray.exe',
  ourAirports: 'ourairports',
  /** Country and region outlines (data/areas). */
  areas: 'areas',
  /** The World VFR tours (data/world-tours). */
  worldTours: 'world-tours',
  /** The X-Plane plugin as its build lays it out: plugin.json and <platform>/XTourGenerator.xpl. */
  plugin: 'plugin',
  /** SEA asset listing every other asset key. */
  manifest: 'asset-manifest.json',
  /** Folder under the data directory for extracted assets. */
  extractedRoot: 'app',
} as const;

export interface AssetPaths {
  readonly webRoot: string;
  readonly builtInLocales: string;
  readonly trayHelper: string;
  readonly ourAirports: string;
  readonly areas: string;
  readonly worldTours: string;
  readonly plugin: string;
}

/** Set to true by the bundler (see scripts/build-server.mjs). */
declare const XTOUR_BUNDLED: boolean | undefined;

export async function resolveAssetPaths(dataDirectory: string): Promise<AssetPaths> {
  if (sea.isSea()) {
    const root = path.join(dataDirectory, AssetLayout.extractedRoot, Application.version);
    await extractSeaAssets(root);
    return {
      ...pathsUnder(root),
      trayHelper: path.join(path.dirname(process.execPath), AssetLayout.trayHelperBeside),
    };
  }
  if (typeof XTOUR_BUNDLED !== 'undefined' && XTOUR_BUNDLED) {
    return pathsUnder(import.meta.dirname);
  }
  const repositoryRoot = path.resolve(import.meta.dirname, '..', '..', '..');
  return {
    webRoot: path.join(repositoryRoot, 'apps', 'web', 'dist'),
    builtInLocales: path.join(repositoryRoot, 'locales'),
    trayHelper: path.join(repositoryRoot, 'apps', 'server', 'build', AssetLayout.trayHelper),
    ourAirports: path.join(repositoryRoot, 'data', 'ourairports'),
    areas: path.join(repositoryRoot, 'data', 'areas'),
    worldTours: path.join(repositoryRoot, 'data', 'world-tours'),
    plugin: path.join(repositoryRoot, 'apps', 'xplane-plugin', 'build', 'XTourGenerator'),
  };
}

function pathsUnder(root: string): AssetPaths {
  return {
    webRoot: path.join(root, AssetLayout.web),
    builtInLocales: path.join(root, AssetLayout.locales),
    trayHelper: path.join(root, AssetLayout.trayHelper),
    ourAirports: path.join(root, AssetLayout.ourAirports),
    areas: path.join(root, AssetLayout.areas),
    worldTours: path.join(root, AssetLayout.worldTours),
    plugin: path.join(root, AssetLayout.plugin),
  };
}

/**
 * Writes every embedded asset to disk. Files are rewritten on each start: they
 * are small, and a rebuilt executable with an unchanged version number must
 * not keep serving the previous build's UI.
 */
async function extractSeaAssets(root: string): Promise<void> {
  const keys = JSON.parse(sea.getAsset(AssetLayout.manifest, 'utf8')) as string[];
  for (const key of keys) {
    const target = path.join(root, ...key.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, new Uint8Array(sea.getAsset(key)));
  }
}
