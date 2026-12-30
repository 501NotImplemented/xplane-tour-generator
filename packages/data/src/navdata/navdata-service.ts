/**
 * X-Plane's navdata for IFR routes (plan, section 22): read from the
 * installation, `Custom Data/` (an AIRAC update) before
 * `Resources/default data/`, as X-Plane does. Read-only: the files are
 * X-Plane's and the provider's, and stay on this computer.
 *
 * Navaids, fixes and airways load on first use (about a second) and stay
 * in memory. The airports with an instrument approach take a scan of
 * every CIFP file: it runs in the background and is kept in the data
 * folder, by folder and AIRAC cycle, so it is made once per cycle.
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  CifpRecord,
  NavDatabase,
  NavdataFiles,
  NavdataFolders,
  parseAirportCodes,
  parseAirways,
  parseCifp,
  parseCycle,
  parseFixes,
  parseNavaids,
  type AirportProcedures,
} from '@xtour/core';

/** What the service tells: the server's pino logger fits. */
export interface NavdataLogger {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

const JsonIndentation = 2;

const ApproachMark = `\n${CifpRecord.approach}:`;
/** CIFP files read at a time while scanning. */
const ScanBatch = 64;
/** Airports whose procedures stay in memory. */
const ProcedureCacheSize = 200;
const IndexVersion = 1;
/** The cycle is in the first line of a navdata file. */
const HeaderChars = 500;

interface ApproachIndex {
  readonly version: number;
  readonly folder: string;
  readonly cycle: string | null;
  readonly airports: readonly string[];
}

export interface NavdataServiceOptions {
  readonly xplaneRoot: () => string | null;
  /** Where the approach index is kept. */
  readonly indexFile: string;
  readonly logger: NavdataLogger;
}

const exists = async (file: string): Promise<boolean> =>
  stat(file).then(
    () => true,
    () => false,
  );

/** Fits `NavdataSource` of `@xtour/api`. */
export class NavdataService {
  private loaded: { folder: string; database: Promise<NavDatabase | undefined> } | undefined;
  private approaches: { folder: string; airports: ReadonlySet<string> } | undefined;
  private codes: { folder: string; airports: ReadonlySet<string> } | undefined;
  private scanning: Promise<void> | undefined;
  private readonly procedureCache = new Map<string, AirportProcedures | null>();

  constructor(private readonly options: NavdataServiceOptions) {}

  /** The navdata folder in use: the update when it has airways, else X-Plane's own. */
  async folder(): Promise<string | undefined> {
    const root = this.options.xplaneRoot();
    if (root === null) return undefined;
    for (const parts of [NavdataFolders.custom, NavdataFolders.default]) {
      const folder = path.join(root, ...parts);
      if (await exists(path.join(folder, NavdataFiles.airways))) return folder;
    }
    return undefined;
  }

  async database(): Promise<NavDatabase | undefined> {
    const folder = await this.folder();
    if (folder === undefined) return undefined;
    if (this.loaded?.folder !== folder) {
      this.procedureCache.clear();
      this.loaded = { folder, database: this.load(folder) };
    }
    return this.loaded.database;
  }

  private async load(folder: string): Promise<NavDatabase | undefined> {
    const started = Date.now();
    try {
      const [fixes, navaids, airways] = await Promise.all(
        [NavdataFiles.fixes, NavdataFiles.navaids, NavdataFiles.airways].map((name) =>
          readFile(path.join(folder, name), 'latin1'),
        ),
      );
      const cycle = await this.cycleOf(folder, airways as string);
      const database = new NavDatabase(
        [...parseFixes(fixes as string), ...parseNavaids(navaids as string)],
        parseAirways(airways as string),
        cycle,
      );
      this.options.logger.info(
        { folder, cycle, airwayPoints: database.airwayNodeCount, ms: Date.now() - started },
        'navdata loaded',
      );
      return database;
    } catch (error) {
      this.options.logger.warn({ err: error, folder }, 'navdata could not be read');
      // Try again next time: the files may be back.
      this.loaded = undefined;
      return undefined;
    }
  }

  private async cycleOf(folder: string, airwaysText?: string): Promise<string | null> {
    const info = await readFile(path.join(folder, NavdataFiles.cycleInfo), 'latin1').catch(
      () => undefined,
    );
    const fromInfo = info === undefined ? null : parseCycle(info);
    if (fromInfo !== null) return fromInfo;
    const header =
      airwaysText?.slice(0, HeaderChars) ??
      (await readFile(path.join(folder, NavdataFiles.airways), 'latin1').catch(() => ''));
    return parseCycle(header.slice(0, HeaderChars));
  }

  /** CIFP of one airport: from the folder in use, else from X-Plane's own data. */
  async procedures(ident: string): Promise<AirportProcedures | null> {
    const key = ident.toUpperCase();
    if (this.procedureCache.has(key)) return this.procedureCache.get(key) ?? null;
    const root = this.options.xplaneRoot();
    let procedures: AirportProcedures | null = null;
    if (root !== null && /^[A-Z0-9]+$/.test(key)) {
      for (const parts of [NavdataFolders.custom, NavdataFolders.default]) {
        const file = path.join(
          root,
          ...parts,
          NavdataFiles.procedureFolder,
          `${key}${NavdataFiles.procedureExtension}`,
        );
        const text = await readFile(file, 'latin1').catch(() => undefined);
        if (text !== undefined) {
          procedures = parseCifp(key, text);
          break;
        }
      }
    }
    if (this.procedureCache.size >= ProcedureCacheSize) {
      const oldest = this.procedureCache.keys().next().value;
      if (oldest !== undefined) this.procedureCache.delete(oldest);
    }
    this.procedureCache.set(key, procedures);
    return procedures;
  }

  /**
   * The codes X-Plane's FMS knows airports by, read once per folder;
   * undefined without navdata.
   */
  async loadAirportCodes(): Promise<ReadonlySet<string> | undefined> {
    const folder = await this.folder();
    if (folder === undefined) return undefined;
    if (this.codes?.folder !== folder) {
      const text = await readFile(path.join(folder, NavdataFiles.airports), 'latin1').catch(
        () => undefined,
      );
      this.codes = text === undefined ? undefined : { folder, airports: parseAirportCodes(text) };
    }
    return this.codes?.airports;
  }

  /** The codes `loadAirportCodes` read last. */
  airportCodes(): ReadonlySet<string> | undefined {
    return this.codes?.airports;
  }

  approachAirports(): ReadonlySet<string> | undefined {
    void this.indexApproaches();
    return this.approaches?.airports;
  }

  /** Builds (or reads back) the approach index once; later calls wait for the same work. */
  indexApproaches(): Promise<void> {
    this.scanning ??= this.scan()
      .catch((error: unknown) => {
        this.options.logger.warn({ err: error }, 'approach index failed');
      })
      .finally(() => {
        this.scanning = undefined;
      });
    return this.scanning;
  }

  private async scan(): Promise<void> {
    const folder = await this.folder();
    if (folder === undefined || this.approaches?.folder === folder) return;
    const cycle = await this.cycleOf(folder);
    const saved = await readFile(this.options.indexFile, 'utf8')
      .then((text) => JSON.parse(text) as ApproachIndex)
      .catch(() => undefined);
    if (saved?.version === IndexVersion && saved.folder === folder && saved.cycle === cycle) {
      this.approaches = { folder, airports: new Set(saved.airports) };
      return;
    }
    const started = Date.now();
    const procedureFolder = path.join(folder, NavdataFiles.procedureFolder);
    const files = (await readdir(procedureFolder)).filter((name) =>
      name.endsWith(NavdataFiles.procedureExtension),
    );
    const airports: string[] = [];
    for (let start = 0; start < files.length; start += ScanBatch) {
      const batch = files.slice(start, start + ScanBatch);
      const found = await Promise.all(
        batch.map(async (name) => {
          const text = await readFile(path.join(procedureFolder, name), 'latin1').catch(() => '');
          return `\n${text}`.includes(ApproachMark)
            ? name.slice(0, -NavdataFiles.procedureExtension.length).toUpperCase()
            : undefined;
        }),
      );
      for (const ident of found) if (ident !== undefined) airports.push(ident);
    }
    this.approaches = { folder, airports: new Set(airports) };
    const index: ApproachIndex = { version: IndexVersion, folder, cycle, airports };
    await mkdir(path.dirname(this.options.indexFile), { recursive: true });
    await writeFile(this.options.indexFile, JSON.stringify(index, null, JsonIndentation));
    this.options.logger.info(
      { folder, cycle, airports: airports.length, ms: Date.now() - started },
      'approach index made',
    );
  }
}
