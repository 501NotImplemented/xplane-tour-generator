/**
 * Keeps the airport database in step with X-Plane's data files.
 *
 * On start, and whenever the user presses "Refresh airport database" (for
 * example after installing custom scenery), every source file is checked;
 * changed files are imported again, unchanged ones are skipped in
 * milliseconds. Today the source is the global apt.dat; Custom Scenery
 * packs join the same refresh in the next M1 slice.
 *
 * A refresh runs in the background, one at a time: a second request while
 * one runs joins it instead of starting another. Search keeps answering
 * from the previous data until the import commits.
 */
import path from 'node:path';
import {
  AirportDatabaseState,
  type AirportDatabaseStatus,
  type AirportDetail,
  type AirportSummary,
} from '@xtour/core';
import { AirportDatabase, DataSourceKind, importAptDat } from '@xtour/data';
import type { Logger } from '../logging';

/** Where X-Plane 12 keeps the global airport file, relative to its folder. */
export const GlobalAptDatPath = [
  'Global Scenery',
  'Global Airports',
  'Earth nav data',
  'apt.dat',
] as const;

export interface AirportDatabaseServiceOptions {
  readonly databaseFile: string;
  readonly xplaneRoot: string | null;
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
      lastRefresh: null,
      error: null,
    };
  }

  current(): AirportDatabaseStatus {
    return this.status;
  }

  search(query: string, limit?: number): AirportSummary[] {
    return this.database.search(query, limit);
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
    this.update({ state: AirportDatabaseState.importing, error: null });
    const started = Date.now();
    try {
      const file = path.join(root, ...GlobalAptDatPath);
      const result = await importAptDat(this.database, file, {
        sourceKind: DataSourceKind.aptDatGlobal,
        force,
      });
      if (result.kind === 'imported') {
        logger.info(
          {
            file,
            airports: result.airports,
            milliseconds: result.milliseconds,
            withoutPosition: result.issues.withoutPosition.length,
            malformedRows: result.issues.malformedRows,
          },
          'airport data imported',
        );
      } else {
        logger.info({ file }, 'airport data unchanged');
      }
      return this.update({
        state: AirportDatabaseState.ready,
        airportCount: this.database.airportCount(),
        lastRefresh: {
          finishedAt: new Date().toISOString(),
          milliseconds: Date.now() - started,
          importedSources: result.kind === 'imported' ? 1 : 0,
        },
      });
    } catch (error) {
      logger.error({ err: error }, 'airport data import failed');
      return this.update({
        state: AirportDatabaseState.failed,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private update(change: Partial<AirportDatabaseStatus>): AirportDatabaseStatus {
    this.status = { ...this.status, ...change };
    this.options.onStatusChanged(this.status);
    return this.status;
  }
}
