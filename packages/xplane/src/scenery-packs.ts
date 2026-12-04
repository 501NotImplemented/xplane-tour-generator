/**
 * `Custom Scenery/scenery_packs.ini`: the order in which X-Plane loads
 * scenery, which is also the order in which airports override each other.
 *
 *     I
 *     1000 Version
 *     SCENERY
 *
 *     SCENERY_PACK Custom Scenery/EDFE Egelsbach/
 *     SCENERY_PACK_DISABLED Custom Scenery/Old Pack/
 *     SCENERY_PACK *GLOBAL_AIRPORTS*
 *     SCENERY_PACK C:\Ortho\zOrtho4XP_+50+030/
 *
 * The first line wins: a pack listed above `*GLOBAL_AIRPORTS*` overrides
 * the global airport data, a pack below it does not. Paths are relative to
 * the X-Plane folder or absolute; both slash kinds occur.
 */
import path from 'node:path';

export const SceneryPacksFile = ['Custom Scenery', 'scenery_packs.ini'] as const;

/** The apt.dat of one pack, relative to the pack's folder. */
export const PackAptDatPath = ['Earth nav data', 'apt.dat'] as const;

/** Where X-Plane 12 keeps the global airport file, relative to its folder. */
export const GlobalAptDatPath = [
  'Global Scenery',
  'Global Airports',
  'Earth nav data',
  'apt.dat',
] as const;

const SceneryPackDirective = {
  enabled: 'SCENERY_PACK',
  disabled: 'SCENERY_PACK_DISABLED',
} as const;
const GlobalAirportsMarker = '*GLOBAL_AIRPORTS*';

export interface SceneryPackEntry {
  /** As written in the file, without the trailing slash. */
  readonly path: string;
  readonly enabled: boolean;
  /** The `*GLOBAL_AIRPORTS*` placeholder for X-Plane's own airports. */
  readonly globalAirports: boolean;
}

export function parseSceneryPacks(text: string): SceneryPackEntry[] {
  const entries: SceneryPackEntry[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const space = line.indexOf(' ');
    if (space < 0) continue;
    const directive = line.slice(0, space);
    if (directive !== SceneryPackDirective.enabled && directive !== SceneryPackDirective.disabled) {
      continue;
    }
    const value = line
      .slice(space + 1)
      .trim()
      .replace(/[\\/]+$/, '');
    if (value === '') continue;
    entries.push({
      path: value,
      enabled: directive === SceneryPackDirective.enabled,
      globalAirports: value === GlobalAirportsMarker,
    });
  }
  return entries;
}

export const AirportSourceKind = { global: 'global', custom: 'custom' } as const;
export type AirportSourceKind = (typeof AirportSourceKind)[keyof typeof AirportSourceKind];

export interface AirportSourceFile {
  readonly kind: AirportSourceKind;
  /** Absolute path of the apt.dat. */
  readonly file: string;
  /** Folder name of the pack, or "Global Airports". */
  readonly packName: string;
  /** 0 is the highest priority: the first pack in the file. */
  readonly priority: number;
}

export const GlobalAirportsPackName = 'Global Airports';

/**
 * The apt.dat files X-Plane reads, highest priority first: every enabled
 * pack that has one, and the global file at the place of
 * `*GLOBAL_AIRPORTS*` (or last, when the file has no such line).
 * `exists` is injected so the rule can be tested without a disk.
 */
export function airportSources(
  xplaneRoot: string,
  entries: readonly SceneryPackEntry[],
  exists: (file: string) => boolean,
): AirportSourceFile[] {
  const sources: AirportSourceFile[] = [];
  const globalFile = path.join(xplaneRoot, ...GlobalAptDatPath);
  let globalAdded = false;
  for (const entry of entries) {
    if (!entry.enabled) continue;
    if (entry.globalAirports) {
      if (!globalAdded) sources.push(globalSource(globalFile, sources.length));
      globalAdded = true;
      continue;
    }
    const folder = path.isAbsolute(entry.path) ? entry.path : path.join(xplaneRoot, entry.path);
    const file = path.join(folder, ...PackAptDatPath);
    if (!exists(file)) continue;
    sources.push({
      kind: AirportSourceKind.custom,
      file,
      packName: path.basename(folder),
      priority: sources.length,
    });
  }
  if (!globalAdded) sources.push(globalSource(globalFile, sources.length));
  return sources;
}

function globalSource(file: string, priority: number): AirportSourceFile {
  return { kind: AirportSourceKind.global, file, packName: GlobalAirportsPackName, priority };
}
