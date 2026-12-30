/**
 * Scenery folders: folders of scenery packs the pilot has downloaded but
 * not installed (docs/features/scenery-folders.md). The application only
 * reads which airports the packs have; it never installs or unpacks one.
 */

/** Why a pack's file told nothing about its airports. */
export const SceneryFileProblem = {
  /** The archive asks for a password. */
  encrypted: 'encrypted',
  /** Damaged or cut short. */
  broken: 'broken',
  /** No program on this computer reads the format (RAR, 7z). */
  noTool: 'no-tool',
  /** Packed in a way that cannot be read, or an installer (.exe). */
  unsupported: 'unsupported',
  tooLarge: 'too-large',
  timeout: 'timeout',
  /** A part of a multi-part archive whose first part is not there. */
  missingVolume: 'missing-volume',
  /** An archive that holds only other archives. */
  nested: 'nested',
  /** The file or folder could not be opened. */
  unreadable: 'unreadable',
} as const;
export type SceneryFileProblem = (typeof SceneryFileProblem)[keyof typeof SceneryFileProblem];

export const SceneryFolderState = {
  /** Read; the airports below are from `scannedAt`. */
  ready: 'ready',
  /** Chosen, but not read yet. */
  notScanned: 'not-scanned',
  /** Not there now (a drive that is not connected): what was read before is kept. */
  missing: 'missing',
} as const;
export type SceneryFolderState = (typeof SceneryFolderState)[keyof typeof SceneryFolderState];

/** A pack in a scenery folder that has an airport. */
export interface SceneryFolderPack {
  /** The pack's own folder name, as it will be called in Custom Scenery. */
  readonly packName: string;
  /** The archive or the unpacked folder it is in. */
  readonly file: string;
}

export interface SceneryFolderAirport {
  readonly ident: string;
  readonly name: string;
  readonly isoCountry: string | null;
  readonly longestRunwayMeters: number | null;
  /** Custom Scenery has a pack with this airport already. */
  readonly installed: boolean;
  /** X-Plane has the airport, with this scenery or without it. */
  readonly inXPlane: boolean;
  /** More than one: the same airport is in several packs. */
  readonly packs: readonly SceneryFolderPack[];
}

export interface SceneryFolderProblem {
  readonly file: string;
  readonly problem: SceneryFileProblem;
}

export interface SceneryFolderReport {
  readonly path: string;
  readonly state: SceneryFolderState;
  readonly scannedAt: string | null;
  /** Packs and archives looked at. */
  readonly files: number;
  readonly airports: readonly SceneryFolderAirport[];
  readonly problems: readonly SceneryFolderProblem[];
  /** Files that were read and have no airport: libraries, meshes, landmarks. */
  readonly withoutAirports: readonly string[];
}

export interface SceneryFoldersStatus {
  readonly folders: readonly SceneryFolderReport[];
  /** The folder being read now, and how far along it is. */
  readonly scanning: {
    readonly path: string;
    readonly done: number;
    readonly total: number;
  } | null;
}

/**
 * What a route does with airports whose scenery waits in a scenery folder:
 * likes them (unless told otherwise), stops at nothing else, or treats
 * them as if the folder were not there.
 */
export const FolderScenery = { prefer: 'prefer', only: 'only', ignore: 'ignore' } as const;
export type FolderScenery = (typeof FolderScenery)[keyof typeof FolderScenery];

/** An airport of a tour whose scenery has to be installed before the flight. */
export interface SceneryToInstall {
  readonly ident: string;
  readonly name: string;
  /** False: until the pack is installed X-Plane does not have the airport at all. */
  readonly inXPlane: boolean;
  readonly packs: readonly SceneryFolderPack[];
}

/** The pack waits in a folder and Custom Scenery has none for this airport. */
export function needsInstall(airport: {
  readonly installedScenery: boolean;
  readonly sceneryFolder?: true;
}): boolean {
  return airport.sceneryFolder === true && !airport.installedScenery;
}
