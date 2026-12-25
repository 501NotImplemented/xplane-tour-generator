/**
 * The pilot's scenery folders (docs/features/scenery-folders.md): packs
 * downloaded, not installed. Reads which airports they have and keeps that
 * in the airport database, so the routes can stop there and the pages say
 * what to install first. The folders themselves are only read.
 *
 * Folders are read one at a time, in the background; a second request
 * waits its turn. An archive that did not change since the last time is
 * not opened again, except one that could not be read. When the folder is
 * gone (a drive that is not connected), what was read before is kept.
 */
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import {
  SceneryFolderState,
  type SceneryFileProblem,
  type SceneryFolderReport,
  type SceneryFoldersStatus,
  type SceneryToInstall,
} from '@xtour/core';
import { parseAptDatText, type AirportDatabase, type SceneryFileScan } from '@xtour/data';
import { detectPlatform, findArchiveTools, type ArchiveTool } from '@xtour/platform';
import { findSceneryContainers, readSceneryContainer, type SceneryContainer } from '@xtour/xplane';
import type { Logger } from '../logging';

/** Archives read at the same time: the disk is the limit, not the processor. */
const ParallelReads = 3;
/** Progress goes to the pages at most this often. */
const ProgressEveryMs = 500;

export const SceneryFolderErrorCode = {
  notAFolder: 'not-a-folder',
  /** Chosen already, or inside a chosen folder, or around one. */
  alreadyChosen: 'folder-already-chosen',
  unknownFolder: 'unknown-folder',
} as const;
export type SceneryFolderErrorCode =
  (typeof SceneryFolderErrorCode)[keyof typeof SceneryFolderErrorCode];

export class SceneryFolderError extends Error {
  constructor(
    readonly code: SceneryFolderErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface SceneryFoldersOptions {
  /** The folders chosen, from the settings. */
  readonly folders: () => readonly string[];
  readonly saveFolders: (folders: readonly string[]) => Promise<void>;
  readonly database: {
    read<T>(work: (database: AirportDatabase) => T): T;
    /** Runs when no refresh is writing; the airports are read again after it. */
    write(work: (database: AirportDatabase) => void): Promise<void>;
  };
  /** The programs that read RAR and 7z; looked for at each scan, one may be new. */
  readonly tools?: () => readonly ArchiveTool[];
  readonly onChanged: (scanning: SceneryFoldersStatus['scanning']) => void;
  readonly now: () => Date;
  readonly logger: Logger;
}

const isFolder = async (folder: string): Promise<boolean> =>
  (await stat(folder).catch(() => null))?.isDirectory() === true;

/** Whether `inner` is `outer` or lies inside it. */
function contains(outer: string, inner: string): boolean {
  const relative = path.relative(outer, inner);
  return (
    relative === '' ||
    (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

export class SceneryFoldersService {
  private scanning: SceneryFoldersStatus['scanning'] = null;
  private queue: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<string>();
  private lastProgress = 0;
  private closed = false;

  constructor(private readonly options: SceneryFoldersOptions) {}

  /** At the start: folders without a scan are read, ones no longer chosen forgotten. */
  async start(): Promise<void> {
    const chosen = this.options.folders();
    const known = this.options.database.read((database) => database.sceneryFolderPaths());
    const gone = known.filter((folder) => !chosen.includes(folder));
    if (gone.length > 0) {
      await this.options.database.write((database) => {
        for (const folder of gone) database.removeSceneryFolder(folder);
      });
    }
    for (const folder of chosen) if (!known.includes(folder)) void this.enqueue(folder);
  }

  async status(): Promise<SceneryFoldersStatus> {
    const folders = await Promise.all(
      this.options.folders().map(async (folder): Promise<SceneryFolderReport> => {
        const report = this.options.database.read((database) => database.sceneryFolder(folder)) ?? {
          path: folder,
          state: SceneryFolderState.notScanned,
          scannedAt: null,
          files: 0,
          airports: [],
          problems: [],
          withoutAirports: [],
        };
        return (await isFolder(folder)) ? report : { ...report, state: SceneryFolderState.missing };
      }),
    );
    return { folders, scanning: this.scanning };
  }

  toInstall(idents: readonly string[]): SceneryToInstall[] {
    return this.options.database.read((database) => database.sceneryToInstall(idents));
  }

  /** Chooses a folder and starts reading it. */
  async add(given: string): Promise<SceneryFoldersStatus> {
    if (!path.isAbsolute(given) || !(await isFolder(given))) {
      throw new SceneryFolderError(SceneryFolderErrorCode.notAFolder, `No folder ${given}.`);
    }
    const folder = path.resolve(given);
    const folders = this.options.folders();
    if (folders.some((other) => contains(other, folder) || contains(folder, other))) {
      throw new SceneryFolderError(
        SceneryFolderErrorCode.alreadyChosen,
        `${folder} is chosen already, or overlaps with a chosen folder.`,
      );
    }
    await this.options.saveFolders([...folders, folder]);
    void this.enqueue(folder);
    return this.status();
  }

  /** Forgets a folder; its files stay where they are. */
  async remove(folder: string): Promise<SceneryFoldersStatus> {
    this.known(folder);
    await this.options.saveFolders(this.options.folders().filter((other) => other !== folder));
    await this.options.database.write((database) => database.removeSceneryFolder(folder));
    this.options.onChanged(this.scanning);
    return this.status();
  }

  /** Starts reading one folder again, or all of them. */
  async scan(folder?: string): Promise<SceneryFoldersStatus> {
    if (folder !== undefined) this.known(folder);
    for (const each of folder === undefined ? this.options.folders() : [folder]) {
      void this.enqueue(each);
    }
    return this.status();
  }

  /** Resolves when every folder asked for is read. */
  settled(): Promise<void> {
    return this.queue;
  }

  /** The application stops: a scan under way ends without writing. */
  close(): void {
    this.closed = true;
  }

  private known(folder: string): void {
    if (!this.options.folders().includes(folder)) {
      throw new SceneryFolderError(
        SceneryFolderErrorCode.unknownFolder,
        `${folder} is not one of the scenery folders.`,
      );
    }
  }

  private enqueue(folder: string): Promise<void> {
    if (this.waiting.has(folder)) return this.queue;
    this.waiting.add(folder);
    // Shown as being read at once, though another folder may come first.
    this.scanning ??= { path: folder, done: 0, total: 0 };
    this.queue = this.queue.then(async () => {
      this.waiting.delete(folder);
      try {
        await this.read(folder);
      } catch (error) {
        this.options.logger.error({ err: error, folder }, 'scenery folder could not be read');
      } finally {
        const next = [...this.waiting][0];
        this.scanning = next === undefined ? null : { path: next, done: 0, total: 0 };
        if (!this.closed) this.options.onChanged(this.scanning);
      }
    });
    return this.queue;
  }

  /** Whether the folder is still wanted. */
  private wanted(folder: string): boolean {
    return !this.closed && this.options.folders().includes(folder);
  }

  private progress(folder: string, done: number, total: number): void {
    this.scanning = { path: folder, done, total };
    const now = Date.now();
    if (now - this.lastProgress < ProgressEveryMs) return;
    this.lastProgress = now;
    this.options.onChanged(this.scanning);
  }

  private async read(folder: string): Promise<void> {
    // Not there now: what was read before stays.
    if (!this.wanted(folder) || !(await isFolder(folder))) return;
    const { logger, database } = this.options;
    const started = Date.now();
    this.progress(folder, 0, 0);
    const containers = await findSceneryContainers(folder);
    const known = new Map(
      database.read((data) => data.sceneryFiles(folder)).map((file) => [file.path, file]),
    );
    const unchanged = (container: SceneryContainer): boolean => {
      const before = known.get(container.path);
      return (
        before !== undefined &&
        before.problem === null &&
        container.problem === null &&
        before.sizeBytes === container.sizeBytes &&
        before.modifiedMs === container.modifiedMs
      );
    };
    const kept = containers.filter(unchanged).map((container) => container.path);
    const toRead = containers.filter((container) => !unchanged(container));
    const tools =
      this.options.tools?.() ?? findArchiveTools(detectPlatform(), process.env, existsSync);

    const scans: SceneryFileScan[] = [];
    let next = 0;
    const work = async (): Promise<void> => {
      while (next < toRead.length && this.wanted(folder)) {
        const container = toRead[next];
        next += 1;
        if (container === undefined) return;
        scans.push(await this.readOne(container, tools));
        this.progress(folder, kept.length + scans.length, containers.length);
      }
    };
    this.progress(folder, kept.length, containers.length);
    await Promise.all(Array.from({ length: ParallelReads }, work));

    // The drive went away meanwhile: half a folder does not replace a whole one.
    if (!this.wanted(folder) || !(await isFolder(folder))) return;
    await database.write((data) => {
      if (!this.wanted(folder)) return;
      data.replaceSceneryFolder(folder, this.options.now().toISOString(), scans, kept);
    });
    logger.info(
      {
        folder,
        files: containers.length,
        read: scans.length,
        problems: scans.filter((scan) => scan.problem !== null).length,
        airports: scans.reduce(
          (sum, scan) => sum + scan.packs.reduce((n, pack) => n + pack.airports.length, 0),
          0,
        ),
        milliseconds: Date.now() - started,
      },
      'scenery folder read',
    );
  }

  private async readOne(
    container: SceneryContainer,
    tools: readonly ArchiveTool[],
  ): Promise<SceneryFileScan> {
    const contents = await readSceneryContainer(container, tools);
    if (contents.problem !== null && contents.detail !== null) {
      this.options.logger.warn(
        { file: container.path, problem: contents.problem, detail: contents.detail },
        'scenery pack skipped',
      );
    }
    // Variants of one airport inside an archive count once.
    const seen = new Set<string>();
    const problem: SceneryFileProblem | null = contents.problem;
    return {
      path: container.path,
      sizeBytes: container.sizeBytes,
      modifiedMs: container.modifiedMs,
      problem,
      packs: contents.packs.map((pack) => ({
        packName: pack.packName,
        innerPath: pack.innerPath,
        airports: parseAptDatText(pack.text).filter((airport) => {
          if (seen.has(airport.ident)) return false;
          seen.add(airport.ident);
          return true;
        }),
      })),
    };
  }
}
