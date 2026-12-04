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
  type AirportSummary,
  type CountrySummary,
} from '@xtour/core';
import { AirportDatabase, importAptDat, importOurAirports } from '@xtour/data';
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
  readonly xplaneRoot: string | null;
  /** Folder of the shipped OurAirports snapshot (data/ourairports). */
  readonly ourAirportsDirectory: string;
  readonly logger: Logger;
  readonly onStatusChanged: (status: AirportDatabaseStatus) => void;
}

export class AirportDatabaseService {
  private readonly database: AirportDatabase;
  private status: AirportDatabaseStatus;
  private running: Promise<AirportDatabaseStatus> | undefined;

  constructor(private readonly options: AirportDatabaseServiceOptions) {
    this.database = AirportDatabase.open(options.databaseFile);
    const airportCount = this.database.airportCount();
    this.status = {
      state:
        options.xplaneRoot === null && airportCount === 0
          ? AirportDatabaseState.unavailable
          : AirportDatabaseState.ready,
      airportCount,
      progress: null,
      lastRefresh: null,
      error: null,
      ourAirportsSnapshot: this.database.ourAirportsSnapshot(),
    };
  }

  current(): AirportDatabaseStatus {
    return this.status;
  }

  search(query: string, filters?: AirportSearchFilters, limit?: number): AirportSummary[] {
    return this.database.search(query, filters, limit);
  }

  countries(): CountrySummary[] {
    return this.database.countries();
  }

  airport(ident: string): AirportDetail | undefined {
    return this.database.airport(ident);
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

  close(): void {
    this.database.close();
  }

  private async run(force: boolean): Promise<AirportDatabaseStatus> {
    const root = this.options.xplaneRoot;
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
      const result = await importOurAirports(this.database, this.options.ourAirportsDirectory);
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
