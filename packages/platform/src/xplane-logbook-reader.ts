/**
 * Reads X-Plane's logbooks (`Output/logbooks/*.txt`, one per pilot, or a
 * file or folder the pilot names anywhere else) and keeps them until a
 * file changes: each read only looks at the files' sizes and times.
 * Read-only: X-Plane owns these files.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseXPlaneLogbook, type LogbookEntry } from '@xtour/core';

export const LogbookFolder = ['Output', 'logbooks'] as const;
const LogbookExtension = '.txt';

export interface LogbookRead {
  readonly entries: readonly LogbookEntry[];
  /** The files differ from the last read. */
  readonly changed: boolean;
}

export class XPlaneLogbookReader {
  private signature = '';
  private entries: readonly LogbookEntry[] = [];

  /**
   * `xplaneRoot` null: no X-Plane found. `chosen`: the logbook file or
   * folder the pilot named, which wins over the installation's.
   */
  constructor(
    private readonly xplaneRoot: () => string | null,
    private readonly chosen: () => string | null = () => null,
  ) {}

  /** The file or folder read: the pilot's choice, else the installation's. */
  where(): string | null {
    const chosen = this.chosen();
    if (chosen !== null && chosen.trim() !== '') return chosen;
    const root = this.xplaneRoot();
    return root === null ? null : path.join(root, ...LogbookFolder);
  }

  async read(): Promise<LogbookRead> {
    const where = this.where();
    const files = where === null ? [] : await logbookFiles(where);
    const signature = files.map((file) => `${file.path}|${file.size}|${file.mtimeMs}`).join('\n');
    if (signature === this.signature) return { entries: this.entries, changed: false };
    const texts = await Promise.all(
      files.map((file) => readFile(file.path, 'latin1').catch(() => '')),
    );
    this.signature = signature;
    this.entries = texts.flatMap((text) => parseXPlaneLogbook(text));
    return { entries: this.entries, changed: true };
  }
}

interface LogbookFile {
  readonly path: string;
  readonly size: number;
  readonly mtimeMs: number;
}

/** The logbook files at `where`: the file itself, or a folder's `.txt` files. */
export async function logbookFiles(where: string): Promise<LogbookFile[]> {
  try {
    const info = await stat(where);
    if (info.isFile()) return [{ path: where, size: info.size, mtimeMs: info.mtimeMs }];
  } catch {
    return [];
  }
  const folder = where;
  let names: string[];
  try {
    names = await readdir(folder);
  } catch {
    return [];
  }
  const files = await Promise.all(
    names
      .filter((name) => name.toLowerCase().endsWith(LogbookExtension))
      .sort()
      .map(async (name) => {
        const file = path.join(folder, name);
        try {
          const info = await stat(file);
          return info.isFile() ? { path: file, size: info.size, mtimeMs: info.mtimeMs } : null;
        } catch {
          return null;
        }
      }),
  );
  return files.filter((file): file is LogbookFile => file !== null);
}
