/**
 * Keeps the airport database in step with X-Plane's data files.
 *
 * On start, and whenever the user presses "Refresh airport database" (for
 * example after installing, removing or reordering custom scenery), the
 * sources are listed from `Custom Scenery/scenery_packs.ini`: every enabled
 * pack with an `apt.dat`, and the global file at the place of
 * `*GLOBAL_AIRPORTS*`. Changed files are imported again, unchanged ones are
 * skipped in milliseconds, removed packs are forgotten, and the database
 * then works out which pack's version of each airport X-Plane uses.
 *
 * The OurAirports snapshot shipped with the application is imported first
 * when its date is new, and every airport not yet matched to it is matched
 * at the end of the refresh (type, alternative names, country).
 *
 * A broken pack file is logged and skipped; it does not stop the refresh.
 * A refresh runs in the background, one at a time: a second request while
 * one runs joins it. Search keeps answering from the previous data.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AirportDatabaseState,
  type AirportDatabaseStatus,
  type AirportSearchFilters,
  type AirportDetail,
  type AirportStarts,
  type AirportMapPoint,
  type AirportSummary,
  type CountrySummary,
  type GeneratorAirport,
  type SceneryToInstall,
} from '@xtour/core';
import {
  AirportDatabase,
  downloadOurAirports,
  importAptDat,
  importOurAirports,
  newestOurAirportsDirectory,
  readOurAirportsRegions,
} from '@xtour/data';
import {
  SceneryPacksFile,
  airportSources,
  parseSceneryPacks,
  type AirportSourceFile,
} from '@xtour/xplane';
import type { Logger } from '../logging';

/** Status events while importing: one per this many sources, not one per file. */
const ProgressEverySources = 50;

export interface AirportDatabaseServiceOptions {
  readonly databaseFile: string;
  /** The X-Plane folder in use; it can change while the application runs. */
  readonly xplaneRoot: () => string | null;
  /** Folder of the OurAirports snapshot shipped with the application (data/ourairports). */
  readonly ourAirportsDirectory: string;
  /** Folder where Update from OurAirports stores its download. */
  readonly ourAirportsDownloadDirectory: string;
  /** Downloads a snapshot into the folder; replaceable in tests. */
  readonly downloadOurAirports?: (directory: string) => Promise<unknown>;
  readonly logger: Logger;
  readonly onStatusChanged: (status: AirportDatabaseStatus) => void;
}

export class AirportDatabaseService {
  private readonly database: AirportDatabase;
  private status: AirportDatabaseStatus;
  private running: Promise<AirportDatabaseStatus> | undefined;
  private downloading: Promise<AirportDatabaseStatus> | undefined;
  private pool: readonly GeneratorAirport[] | undefined;
  private regionNames: ReadonlyMap<string, string> = new Map();

  constructor(private readonly options: AirportDatabaseServiceOptions) {
    this.database = AirportDatabase.open(options.databaseFile);
    const airportCount = this.database.airportCount();
    this.status = {
      state:
        options.xplaneRoot() === null && airportCount === 0
          ? AirportDatabaseState.unavailable
          : AirportDatabaseState.ready,
      airportCount,
      progress: null,
      lastRefresh: null,
      error: null,
      ourAirportsSnapshot: this.database.ourAirportsSnapshot(),
      ourAirportsDownloading: false,
      ourAirportsError: null,
    };
  }

  current(): AirportDatabaseStatus {
    return this.status;
  }

  search(query: string, filters?: AirportSearchFilters, limit?: number): AirportSummary[] {
    return this.database.search(query, filters, limit);
  }

  mapPoints(filters?: AirportSearchFilters): AirportMapPoint[] {
    return this.database.mapPoints(filters);
  }

  /** Of these airports, the ones whose scenery waits in a scenery folder. */
  sceneryToInstall(idents: readonly string[]): SceneryToInstall[] {
    return this.database.sceneryToInstall(idents);
  }

  countries(): CountrySummary[] {
    return this.database.countries();
  }

  airport(ident: string): AirportDetail | undefined {
    return this.database.airport(ident);
  }

  airportStarts(ident: string): AirportStarts | undefined {
    return this.database.airportStarts(ident);
  }

  /** Date of the OurAirports snapshot the airports were matched with. */
  /** The English name of an ISO 3166-2 region (OurAirports), when known. */
  regionName(code: string): string | undefined {
    return this.regionNames.get(code);
  }

  ourAirportsSnapshot(): string | null {
    return this.status.ourAirportsSnapshot;
  }

  /**
   * Every land airport with its runways, for the route generator. Read once
   * (about 40,000 airports) and kept until the next refresh changes the data.
   */
  generatorPool(): readonly GeneratorAirport[] {
    this.pool ??= this.database.generatorPool();
    return this.pool;
  }

  /**
   * Checks every source and imports what changed. `force` reads every source
   * again even if it looks unchanged.
   */
  refresh(force = false): Promise<AirportDatabaseStatus> {
    this.running ??= this.run(force).finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  /**
   * Another X-Plane folder is in use: its airports are read once a refresh
   * already under way (of the old folder) is over.
   */
  folderChanged(): Promise<AirportDatabaseStatus> {
    return (this.running ?? Promise.resolve()).then(() => this.refresh());
  }

  /**
   * Downloads the current OurAirports data and refreshes with it. Answers
   * when both are done; a second request while one runs joins it.
   */
  updateOurAirports(): Promise<AirportDatabaseStatus> {
    this.downloading ??= this.download().finally(() => {
      this.downloading = undefined;
    });
    return this.downloading;
  }

  private async download(): Promise<AirportDatabaseStatus> {
    const { logger } = this.options;
    this.update({ ourAirportsDownloading: true, ourAirportsError: null });
    try {
      const download = this.options.downloadOurAirports ?? downloadOurAirports;
      await download(this.options.ourAirportsDownloadDirectory);
      logger.info('OurAirports snapshot downloaded');
    } catch (error) {
      logger.warn({ err: error }, 'OurAirports download failed');
      return this.update({
        ourAirportsDownloading: false,
        ourAirportsError: error instanceof Error ? error.message : String(error),
      });
    }
    this.update({ ourAirportsDownloading: false });
    await this.running; // a refresh already under way would not see the new files
    return this.refresh();
  }

  read<T>(work: (database: AirportDatabase) => T): T {
    return work(this.database);
  }

  /**
   * Changes the airports outside a refresh (the scenery folders). `work`
   * runs at once and to its end, so it must not meet an import's open
   * transaction: a refresh under way is waited for.
   */
  async write(work: (database: AirportDatabase) => void): Promise<void> {
    while (this.running !== undefined) await this.running;
    work(this.database);
    this.pool = undefined;
    this.update({ airportCount: this.database.airportCount() });
  }

  close(): void {
    this.database.close();
  }

  private async run(force: boolean): Promise<AirportDatabaseStatus> {
    const root = this.options.xplaneRoot();
    if (root === null) return this.status;
    const { logger } = this.options;
    const started = Date.now();
    try {
      await this.importOurAirports();
      const sources = await this.listSources(root);
      this.update({
        state: AirportDatabaseState.importing,
        progress: { done: 0, total: sources.length },
        error: null,
      });

      let imported = 0;
      let airportsRead = 0;
      const failed: string[] = [];
      for (const [index, source] of sources.entries()) {
        try {
          const result = await importAptDat(this.database, source.file, {
            sourceKind: source.kind,
            packName: source.packName,
            priority: source.priority,
            force,
          });
          if (result.kind === 'imported') {
            imported += 1;
            airportsRead += result.airports;
          }
        } catch (error) {
          failed.push(source.packName);
          logger.warn({ err: error, file: source.file }, 'scenery pack apt.dat skipped');
        }
        const done = index + 1;
        if (done % ProgressEverySources === 0) {
          this.update({ progress: { done, total: sources.length } });
        }
      }

      const { removedSources } = this.database.finishRefresh(
        sources.map((source) => ({
          path: source.file,
          packName: source.packName,
          priority: source.priority,
        })),
      );
      this.pool = undefined;
      const milliseconds = Date.now() - started;
      logger.info(
        {
          sources: sources.length,
          imported,
          airportsRead,
          removedSources,
          failed: failed.length,
          milliseconds,
        },
        'airport database refreshed',
      );
      return this.update({
        state: AirportDatabaseState.ready,
        airportCount: this.database.airportCount(),
        progress: null,
        lastRefresh: {
          finishedAt: new Date().toISOString(),
          milliseconds,
          sources: sources.length,
          importedSources: imported,
          removedSources,
          failedSources: failed,
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'airport database refresh failed');
      return this.update({
        state: AirportDatabaseState.failed,
        progress: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * A broken snapshot is logged and skipped: apt.dat alone still works,
   * only without OurAirports' names and types.
   */
  private async importOurAirports(): Promise<void> {
    try {
      const directory = await newestOurAirportsDirectory([
        this.options.ourAirportsDirectory,
        this.options.ourAirportsDownloadDirectory,
      ]);
      if (directory === undefined) throw new Error('no OurAirports snapshot found');
      const result = await importOurAirports(this.database, directory);
      this.regionNames = await readOurAirportsRegions(directory);
      if (result.kind === 'imported') {
        this.options.logger.info(result, 'OurAirports snapshot imported');
      }
      this.update({ ourAirportsSnapshot: result.snapshot });
    } catch (error) {
      this.options.logger.warn({ err: error }, 'OurAirports snapshot skipped');
    }
  }

  /** The packs of scenery_packs.ini that have airports, global included. */
  private async listSources(root: string): Promise<AirportSourceFile[]> {
    let text = '';
    try {
      text = await readFile(path.join(root, ...SceneryPacksFile), 'utf8');
    } catch {
      this.options.logger.info('no scenery_packs.ini; using the global airports only');
    }
    return airportSources(root, parseSceneryPacks(text), existsSync);
  }

  private update(change: Partial<AirportDatabaseStatus>): AirportDatabaseStatus {
    this.status = { ...this.status, ...change };
    this.options.onStatusChanged(this.status);
    return this.status;
  }
}
