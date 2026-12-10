/**
 * Reads Little Navmap's logbook (`little_navmap_db/little_navmap_logbook.sqlite`
 * beside its settings) and keeps it until the file changes. Read-only:
 * Little Navmap owns the file, and may have it open.
 */
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { lnmLogbookEntries, type LnmLogbookRow, type LogbookEntry } from '@xtour/core';
import type { LogbookRead } from './xplane-logbook-reader';

export const LnmLogbookFiles = {
  folder: 'little_navmap_db',
  file: 'little_navmap_logbook.sqlite',
} as const;

/** The logbook file, beside Little Navmap's settings file, whether or not it exists. */
export function littleNavmapLogbookFile(settingsFile: string): string {
  return path.join(path.dirname(settingsFile), LnmLogbookFiles.folder, LnmLogbookFiles.file);
}

const RowsQuery = `SELECT departure_ident AS departureIdent, destination_ident AS destinationIdent,
    departure_time AS departureTime, destination_time AS destinationTime,
    departure_time_sim AS departureTimeSim, simulator, aircraft_type AS aircraftType,
    aircraft_name AS aircraftName, aircraft_registration AS registration
  FROM logbook ORDER BY departure_time, logbook_id`;

export class LittleNavmapLogbookReader {
  private signature = '';
  private entries: readonly LogbookEntry[] = [];

  /** `file` null: Little Navmap's logbook is not read. */
  constructor(private readonly file: () => string | null) {}

  async read(): Promise<LogbookRead> {
    const file = this.file();
    let signature = '';
    if (file !== null) {
      try {
        const info = await stat(file);
        signature = `${file}|${info.size}|${info.mtimeMs}`;
      } catch {
        signature = '';
      }
    }
    if (signature === this.signature) return { entries: this.entries, changed: false };
    this.signature = signature;
    this.entries = signature === '' || file === null ? [] : readRows(file);
    return { entries: this.entries, changed: true };
  }
}

function readRows(file: string): LogbookEntry[] {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    return lnmLogbookEntries(database.prepare(RowsQuery).all() as unknown as LnmLogbookRow[]);
  } finally {
    database.close();
  }
}
