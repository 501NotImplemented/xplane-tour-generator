/**
 * Scenery packs that are not installed: a folder of downloads, each an
 * archive or an unpacked pack. This finds them and reads their apt.dat
 * texts; nothing is written, unpacked or moved.
 *
 * A pack is a folder with `Earth nav data/apt.dat`, on the disk or inside
 * an archive. Another pack inside a pack (a variant, a second copy) is not
 * one of its own: only the outer one is what the pilot installs.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { SceneryFileProblem } from '@xtour/core';
import { ArchiveError, isArchive, readArchive, type ArchiveTool } from '@xtour/platform';
import { SceneryFolderLimit } from './scenery-folder.constants';
import { PackAptDatPath } from './scenery-packs';

export interface SceneryContainer {
  /** The archive, or the folder of an unpacked pack. */
  readonly path: string;
  readonly kind: 'archive' | 'folder';
  /** Size and time of the archive, or of the pack's apt.dat: the same means unchanged. */
  readonly sizeBytes: number;
  readonly modifiedMs: number;
  /** Known without opening it (an installer, a part without the first). */
  readonly problem: SceneryFileProblem | null;
}

export interface PackAptDat {
  readonly packName: string;
  /** Where the apt.dat is inside the container, with forward slashes. */
  readonly innerPath: string;
  readonly text: string;
}

export interface ContainerContents {
  readonly packs: readonly PackAptDat[];
  readonly problem: SceneryFileProblem | null;
  /** For the log. */
  readonly detail: string | null;
}

const [NavDataFolder, AptDatFile] = PackAptDatPath;
/** Volumes of one archive: name.part1.rar, name.part02.rar. */
const VolumeName = /^(.*)\.part(\d+)\.rar$/i;
/** Files a pack may come as that cannot be looked into: installers, split archives. */
const UnreadableName = /\.(exe|msi|dmg|pkg|\d{3})$/i;
/** What macOS adds to archives beside the real files. */
const MacFolder = '__macosx';

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** Every pack and archive under `root`. A folder that cannot be opened is reported, not fatal. */
export async function findSceneryContainers(root: string): Promise<SceneryContainer[]> {
  const found: SceneryContainer[] = [];
  const unreadable = (file: string): void => {
    found.push({
      path: file,
      kind: 'folder',
      sizeBytes: 0,
      modifiedMs: 0,
      problem: SceneryFileProblem.unreadable,
    });
  };

  const addFile = async (
    file: string,
    kind: SceneryContainer['kind'],
    dataFile: string,
    problem: SceneryFileProblem | null,
  ): Promise<void> => {
    try {
      const info = await stat(dataFile);
      found.push({
        path: file,
        kind,
        sizeBytes: info.size,
        modifiedMs: Math.trunc(info.mtimeMs),
        problem,
      });
    } catch {
      unreadable(file);
    }
  };

  const visit = async (folder: string, depth: number): Promise<void> => {
    let entries;
    try {
      entries = await readdir(folder, { withFileTypes: true });
    } catch (error) {
      // The chosen folder itself: the caller says it is missing.
      if (depth === 0) throw error;
      unreadable(folder);
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    // Links are not followed: isDirectory() is false for them, so no loops.
    const navData = entries.find((entry) => entry.isDirectory() && same(entry.name, NavDataFolder));
    if (navData !== undefined) {
      const inside = path.join(folder, navData.name);
      const names = await readdir(inside).catch(() => []);
      const aptDat = names.find((name) => same(name, AptDatFile));
      await addFile(
        folder,
        'folder',
        aptDat === undefined ? inside : path.join(inside, aptDat),
        null,
      );
      if (depth > 0) return;
    }

    const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
    const missing = new Set<string>();
    for (const name of files) {
      const file = path.join(folder, name);
      const volume = VolumeName.exec(name);
      if (volume !== null && Number(volume[VolumePart.number]) > 1) {
        const set = (volume[VolumePart.name] ?? '').toLowerCase();
        const hasFirst = files.some((other) => {
          const part = VolumeName.exec(other);
          return (
            part !== null &&
            part[VolumePart.name]?.toLowerCase() === set &&
            Number(part[VolumePart.number]) === 1
          );
        });
        if (hasFirst || missing.has(set)) continue;
        missing.add(set);
        await addFile(file, 'archive', file, SceneryFileProblem.missingVolume);
      } else if (isArchive(name)) {
        await addFile(file, 'archive', file, null);
      } else if (UnreadableName.test(name)) {
        await addFile(file, 'archive', file, SceneryFileProblem.unsupported);
      }
    }
    if (depth >= SceneryFolderLimit.maxDepth) return;
    for (const entry of entries) {
      if (entry.isDirectory() && entry !== navData) {
        await visit(path.join(folder, entry.name), depth + 1);
      }
    }
  };

  await visit(root, 0);
  return found;
}

const VolumePart = { name: 1, number: 2 } as const;

/** The apt.dat of every pack among an archive's names, outermost first. */
export function packAptDats(names: readonly string[]): string[] {
  const tail = `${NavDataFolder}/${AptDatFile}`.toLowerCase();
  const packs = names
    .filter((name) => {
      const lower = name.toLowerCase();
      return (
        (lower === tail || lower.endsWith(`/${tail}`)) && !lower.split('/').includes(MacFolder)
      );
    })
    .map((name) => ({ name, folder: name.slice(0, name.length - tail.length) }))
    .sort(
      (a, b) =>
        a.folder.split('/').length - b.folder.split('/').length || a.name.localeCompare(b.name),
    );
  const outer: typeof packs = [];
  for (const pack of packs) {
    if (!outer.some((other) => pack.folder.startsWith(other.folder))) outer.push(pack);
  }
  return outer.slice(0, SceneryFolderLimit.maxPacksPerFile).map((pack) => pack.name);
}

/** An archive without its extension and part number: the name of a pack at its root. */
function archiveName(file: string): string {
  const volume = VolumeName.exec(path.basename(file));
  return volume?.[VolumePart.name] ?? path.basename(file, path.extname(file));
}

const NavDataInside = new RegExp(`(^|/)${NavDataFolder}(/|$)`, 'i');

/** The apt.dat texts of one container; a problem instead of an exception. */
export async function readSceneryContainer(
  container: SceneryContainer,
  tools: readonly ArchiveTool[],
): Promise<ContainerContents> {
  if (container.problem !== null) {
    return { packs: [], problem: container.problem, detail: null };
  }
  try {
    if (container.kind === 'folder') return await readPackFolder(container.path);
    const { names, files } = await readArchive(container.path, tools, packAptDats);
    if (files.size === 0) {
      const nested = names.some(isArchive) && !names.some((name) => NavDataInside.test(name));
      return { packs: [], problem: nested ? SceneryFileProblem.nested : null, detail: null };
    }
    return {
      packs: [...files].map(([innerPath, content]) => ({
        packName: innerPath.split('/').at(PackFolderFromEnd) ?? archiveName(container.path),
        innerPath,
        text: content.toString('utf8'),
      })),
      problem: null,
      detail: null,
    };
  } catch (error) {
    return {
      packs: [],
      problem: error instanceof ArchiveError ? error.problem : SceneryFileProblem.unreadable,
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/** `<pack>/Earth nav data/apt.dat`: the pack's folder, counted from the end. */
const PackFolderFromEnd = -3;

async function readPackFolder(folder: string): Promise<ContainerContents> {
  const inside = (await readdir(folder)).find((name) => same(name, NavDataFolder));
  const name =
    inside === undefined
      ? undefined
      : (await readdir(path.join(folder, inside))).find((entry) => same(entry, AptDatFile));
  if (inside === undefined || name === undefined) return { packs: [], problem: null, detail: null };
  return {
    packs: [
      {
        packName: path.basename(folder),
        innerPath: `${inside}/${name}`,
        text: await readFile(path.join(folder, inside, name), 'utf8'),
      },
    ],
    problem: null,
    detail: null,
  };
}
