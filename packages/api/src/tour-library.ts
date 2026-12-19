/**
 * The local tour library (plan, section 13; milestone M5): one canonical
 * tour per file, `<id>.json`, in the application's `tours` folder.
 *
 * Nothing is lost silently (section 23.1): before a tour is changed, the
 * version it replaces is kept in `history/<id>/`; a deleted tour is moved
 * to `trash/`, not erased. A new tour never takes the file of another.
 * Every file read passes the tour schema; a file that does not is listed
 * as a problem, never half read.
 *
 * The author's cover image of a tour lives in `covers/<id>.<extension>`;
 * a deleted tour's cover goes to `trash/` with it.
 *
 * Saves of the M4 draft format (`xtour-draft`) are turned into tours the
 * first time the library is read, and the draft files move to `history/`.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  CoverExtension,
  CoverFormat,
  searchTextMatches,
  summarizeTour,
  tourFromCandidate,
  tourSearchText,
  TourFormat,
  type GeneratorRequest,
  type RouteCandidate,
  type CoverMediaType,
  type Tour,
  type TourProvenance,
  type TourStatus,
  type TourSummary,
} from '@xtour/core';
import { TourDraftFormat } from './api.constants';
import { TourSchema } from './tour-schema';

const JsonIndent = 2;
const FileExistsCode = 'EEXIST';
const NotFoundCode = 'ENOENT';
const Uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DraftsFolder = 'drafts';
/** Times a change runs again when another process keeps writing the tour; the last write wins. */
const MaxModifyAttempts = 5;

/** "2026-12-04T21:12:22.123Z" → "20261204-211222123" */
const stamp = (iso: string): string => iso.replace(/[-:.]/g, '').replace('T', '-').replace('Z', '');

export const isTourId = (id: string): boolean => Uuid.test(id);

export interface TourFilter {
  readonly query?: string;
  readonly tag?: string;
  readonly favorite?: boolean;
  readonly status?: TourStatus;
}

export interface LibraryProblem {
  readonly file: string;
  readonly message: string;
}

export interface TourListing {
  readonly tours: readonly TourSummary[];
  /** Files that are not valid tours; left where they are. */
  readonly problems: readonly LibraryProblem[];
}

/** An M4 save, as tour-store wrote it. */
interface TourDraft {
  readonly format: typeof TourDraftFormat.name;
  readonly name: string;
  readonly savedAt: string;
  readonly request: GeneratorRequest;
  readonly rank: number;
  readonly candidate: RouteCandidate;
  readonly provenance: {
    readonly sources: readonly string[];
    readonly method?: string;
    readonly at: string;
  };
}

/**
 * What the list needs of one tour file, kept while the file is unchanged:
 * a library of a few thousand tours of up to a megabyte each would take
 * seconds to read and check on every listing.
 */
interface ListEntry {
  readonly mtimeMs: number;
  readonly size: number;
  readonly summary?: TourSummary;
  readonly search?: string;
  readonly tags?: readonly string[];
  readonly favorite?: boolean;
  readonly status?: TourStatus;
  readonly updatedAt?: string;
  readonly problem?: string;
}

function readEntry(text: string, mtimeMs: number, size: number): ListEntry {
  try {
    const parsed = TourSchema.safeParse(JSON.parse(text));
    if (!parsed.success) {
      return { mtimeMs, size, problem: parsed.error.issues[0]?.message ?? 'invalid' };
    }
    const tour = parsed.data;
    return {
      mtimeMs,
      size,
      summary: summarizeTour(tour),
      search: tourSearchText(tour),
      tags: tour.tags.map((tag) => tag.toLocaleLowerCase()),
      favorite: tour.favorite,
      status: tour.progress.status,
      updatedAt: tour.updatedAt,
    };
  } catch (error) {
    return { mtimeMs, size, problem: (error as Error).message };
  }
}

export class TourLibrary {
  private migrated = false;
  private readonly entries = new Map<string, ListEntry>();
  /** The write of each tour under way, so the next one waits for it. */
  private readonly writing = new Map<string, Promise<void>>();

  constructor(
    readonly directory: string,
    private readonly application: string,
  ) {}

  private file(id: string): string {
    if (!isTourId(id)) throw new Error(`not a tour id: ${id}`);
    return path.join(this.directory, `${id.toLowerCase()}${TourFormat.fileExtension}`);
  }

  async list(filter: TourFilter = {}): Promise<TourListing> {
    const { entries, problems } = await this.readEntries();
    const tag = filter.tag?.toLocaleLowerCase();
    const kept = entries.filter(
      (entry) =>
        (filter.query === undefined || searchTextMatches(entry.search, filter.query)) &&
        (tag === undefined || entry.tags.includes(tag)) &&
        (filter.favorite === undefined || entry.favorite === filter.favorite) &&
        (filter.status === undefined || entry.status === filter.status),
    );
    kept.sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.summary.name.localeCompare(b.summary.name),
    );
    return { tours: kept.map((entry) => entry.summary), problems };
  }

  /** The tour, or undefined when the library has none with this id. */
  async get(id: string): Promise<Tour | undefined> {
    if (!isTourId(id)) return undefined;
    await this.migrateDrafts();
    let text: string;
    try {
      text = await readFile(this.file(id), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
    return TourSchema.parse(JSON.parse(text));
  }

  /** Adds a new tour; fails if one with its id is already there. */
  async create(tour: Tour): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.file(tour.id), json(TourSchema.parse(tour)), {
      encoding: 'utf8',
      flag: 'wx',
    });
    this.entries.delete(path.basename(this.file(tour.id)));
  }

  /**
   * Replaces a tour, keeping the version it replaces in the history. The
   * caller's copy wins over whatever is on disk: for a change worked out
   * from the tour as it is, use `modify`, which cannot lose another
   * writer's change.
   */
  async update(tour: Tour): Promise<void> {
    await this.serialized(tour.id, async () => {
      const previous = await readFile(this.file(tour.id), 'utf8');
      await this.replace(tour, previous);
    });
  }

  /**
   * Changes a tour as it is on disk now (section 23.1, nothing lost
   * silently). Writes of one tour in this process wait for each other;
   * another process (the MCP server shares the folder) that writes the
   * tour between this read and this write makes the change run again on
   * its version, so neither change is lost. `change` returns the new tour,
   * or undefined to leave it as it is; it may run more than once and must
   * not wait on the network. Undefined when there is no such tour.
   */
  async modify(
    id: string,
    change: (current: Tour) => Tour | undefined | Promise<Tour | undefined>,
  ): Promise<Tour | undefined> {
    if (!isTourId(id)) return undefined;
    await this.migrateDrafts();
    return this.serialized(id, async () => {
      for (let attempt = 1; ; attempt += 1) {
        let previous: string;
        try {
          previous = await readFile(this.file(id), 'utf8');
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
          throw error;
        }
        const current = TourSchema.parse(JSON.parse(previous));
        const changed = await change(current);
        if (changed === undefined) return current;
        if (changed.id !== current.id) throw new Error('a change may not give a tour a new id');
        const written = await this.replace(changed, previous, attempt < MaxModifyAttempts);
        if (written) return changed;
      }
    });
  }

  /**
   * Writes the tour over `previous` (the text read before the change).
   * With `onlyIfUnchanged`, gives up (false) when the file no longer holds
   * that text: another process wrote it meanwhile.
   */
  private async replace(tour: Tour, previous: string, onlyIfUnchanged = false): Promise<boolean> {
    const file = this.file(tour.id);
    const checked = TourSchema.parse(tour);
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, json(checked), 'utf8');
    if (onlyIfUnchanged && (await readFile(file, 'utf8')) !== previous) {
      await rm(temporary, { force: true });
      return false;
    }
    const history = path.join(this.directory, TourFormat.historyFolder, tour.id.toLowerCase());
    await mkdir(history, { recursive: true });
    const old = TourSchema.safeParse(JSON.parse(previous));
    const oldStamp = old.success ? stamp(old.data.updatedAt) : stamp(new Date().toISOString());
    await writeExclusive(
      history,
      `${oldStamp}-v${old.success ? old.data.version : 'unknown'}`,
      previous,
    );
    await rename(temporary, file);
    this.entries.delete(path.basename(file));
    return true;
  }

  /** Runs the writes of one tour one after another. */
  private async serialized<T>(id: string, work: () => Promise<T>): Promise<T> {
    const key = id.toLowerCase();
    const before = this.writing.get(key) ?? Promise.resolve();
    const run = before.then(work, work);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.writing.set(key, settled);
    try {
      return await run;
    } finally {
      if (this.writing.get(key) === settled) this.writing.delete(key);
    }
  }

  /** Moves the tour to the trash folder. */
  async remove(id: string, now: Date): Promise<boolean> {
    const file = this.file(id);
    const trash = path.join(this.directory, TourFormat.trashFolder);
    await mkdir(trash, { recursive: true });
    try {
      const base = `${id.toLowerCase()}-${stamp(now.toISOString())}`;
      await rename(file, path.join(trash, `${base}${TourFormat.fileExtension}`));
      for (const [mediaType, extension] of Object.entries(CoverExtension)) {
        try {
          await rename(
            this.coverFile(id, mediaType as CoverMediaType),
            path.join(trash, `${base}.${extension}`),
          );
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== NotFoundCode) throw error;
        }
      }
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return false;
      throw error;
    }
  }

  private coverFile(id: string, mediaType: CoverMediaType): string {
    if (!isTourId(id)) throw new Error(`not a tour id: ${id}`);
    return path.join(
      this.directory,
      CoverFormat.folder,
      `${id.toLowerCase()}.${CoverExtension[mediaType]}`,
    );
  }

  /** Stores the tour's cover image, replacing one of any type. */
  async writeCover(id: string, mediaType: CoverMediaType, bytes: Uint8Array): Promise<void> {
    await this.removeCover(id);
    const file = this.coverFile(id, mediaType);
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  }

  /** The tour's cover image, or undefined when there is none. */
  async readCover(id: string, mediaType: CoverMediaType): Promise<Uint8Array | undefined> {
    try {
      return new Uint8Array(await readFile(this.coverFile(id, mediaType)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
  }

  /** Removes the tour's cover image of every type. */
  async removeCover(id: string): Promise<void> {
    for (const mediaType of Object.keys(CoverExtension) as CoverMediaType[]) {
      await rm(this.coverFile(id, mediaType), { force: true });
    }
  }

  /** Earlier versions of a tour, newest first (file names). */
  async history(id: string): Promise<string[]> {
    if (!isTourId(id)) return [];
    try {
      const names = await readdir(
        path.join(this.directory, TourFormat.historyFolder, id.toLowerCase()),
      );
      return names.sort().reverse();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
  }

  /** Every tour file as the list needs it; a file is read again only once it changed. */
  private async readEntries(): Promise<{
    entries: Required<Omit<ListEntry, 'problem'>>[];
    problems: LibraryProblem[];
  }> {
    await this.migrateDrafts();
    const entries: Required<Omit<ListEntry, 'problem'>>[] = [];
    const problems: LibraryProblem[] = [];
    const names = await this.jsonFiles();
    const present = new Set(names);
    for (const name of [...this.entries.keys()]) {
      if (!present.has(name)) this.entries.delete(name);
    }
    for (const name of names) {
      const file = path.join(this.directory, name);
      let entry = this.entries.get(name);
      try {
        const info = await stat(file);
        if (entry?.mtimeMs !== info.mtimeMs || entry.size !== info.size) {
          entry = readEntry(await readFile(file, 'utf8'), info.mtimeMs, info.size);
          this.entries.set(name, entry);
        }
      } catch (error) {
        this.entries.delete(name);
        problems.push({ file: name, message: (error as Error).message });
        continue;
      }
      if (entry.problem !== undefined) problems.push({ file: name, message: entry.problem });
      else entries.push(entry as Required<Omit<ListEntry, 'problem'>>);
    }
    return { entries, problems };
  }

  private async jsonFiles(): Promise<string[]> {
    try {
      return (await readdir(this.directory, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(TourFormat.fileExtension))
        .map((entry) => entry.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
  }

  /** M4 drafts become tours (once per library). */
  private async migrateDrafts(): Promise<void> {
    if (this.migrated) return;
    this.migrated = true;
    for (const name of await this.jsonFiles()) {
      if (isTourId(name.slice(0, -TourFormat.fileExtension.length))) continue;
      const file = path.join(this.directory, name);
      let draft: TourDraft;
      try {
        draft = JSON.parse(await readFile(file, 'utf8')) as TourDraft;
      } catch {
        continue;
      }
      if (draft.format !== TourDraftFormat.name) continue;
      const provenance: TourProvenance = {
        application: this.application,
        sources: draft.provenance.sources,
        method: draft.provenance.method ?? null,
        at: draft.provenance.at,
      };
      const tour = tourFromCandidate(draft.candidate, draft.request, draft.rank, {
        id: randomUUID(),
        name: draft.name,
        now: new Date(draft.savedAt),
        provenance,
      });
      const checked = TourSchema.safeParse(tour);
      if (!checked.success) continue;
      await this.create(checked.data);
      const drafts = path.join(this.directory, TourFormat.historyFolder, DraftsFolder);
      await mkdir(drafts, { recursive: true });
      await rename(file, path.join(drafts, name));
    }
  }
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, JsonIndent)}\n`;
}

/** Writes `<base>.json`, or `<base>-2.json`… when taken. */
async function writeExclusive(directory: string, base: string, content: string): Promise<string> {
  for (let clash = 1; ; clash += 1) {
    const name = `${clash === 1 ? base : `${base}-${clash}`}${TourFormat.fileExtension}`;
    try {
      await writeFile(path.join(directory, name), content, { encoding: 'utf8', flag: 'wx' });
      return name;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== FileExistsCode) throw error;
    }
  }
}
