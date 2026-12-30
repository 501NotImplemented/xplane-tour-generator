/**
 * Imports one `apt.dat` file into the airport database.
 *
 * The file is streamed through the parser into a single transaction, so the
 * 380 MB global file needs little memory and a failure keeps the previous
 * data. A file whose size and modification time match the last import is
 * skipped (the plan's "incremental re-import < 10 s").
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { AptDatParser } from '../apt-dat/apt-dat-parser';
import type { AptAirport, AptDatParseIssues } from '../apt-dat/apt-dat-types';
import type { AirportDatabase, DataSourceFile } from '../database/airport-database';

/**
 * Where an apt.dat comes from: 'custom' sources mark their airports as
 * installed scenery, 'available' ones are packs in a scenery folder, not
 * installed: they never replace what X-Plane has.
 */
export const DataSourceKind = {
  global: 'global',
  custom: 'custom',
  available: 'available',
} as const;

/** The airports of an apt.dat already in memory (one read out of an archive). */
export function parseAptDatText(text: string): AptAirport[] {
  const parser = new AptDatParser();
  const airports: AptAirport[] = [];
  const keep = (airport: AptAirport | undefined | null): void => {
    if (airport) airports.push(airport);
  };
  for (const line of text.split(/\r\n|\n|\r/)) keep(parser.push(line));
  keep(parser.finish());
  return airports;
}

export type AptDatImportResult =
  | { readonly kind: 'unchanged'; readonly source: DataSourceFile }
  | {
      readonly kind: 'imported';
      readonly source: DataSourceFile;
      readonly airports: number;
      readonly milliseconds: number;
      readonly issues: AptDatParseIssues;
    };

export interface AptDatImportOptions {
  readonly sourceKind: string;
  readonly packName: string;
  /** 0 wins (scenery_packs.ini order). */
  readonly priority: number;
  /** Import even when the file looks unchanged. */
  readonly force?: boolean;
}

export async function importAptDat(
  database: AirportDatabase,
  file: string,
  options: AptDatImportOptions,
): Promise<AptDatImportResult> {
  const info = await stat(file);
  const source: DataSourceFile = {
    kind: options.sourceKind,
    path: file,
    packName: options.packName,
    priority: options.priority,
    sizeBytes: info.size,
    modifiedMs: Math.trunc(info.mtimeMs),
  };
  if (!options.force && database.isImported(source)) return { kind: 'unchanged', source };

  const started = Date.now();
  const parser = new AptDatParser();
  const transaction = database.beginImport(source);
  try {
    const lines = createInterface({
      input: createReadStream(file, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });
    for await (const line of lines) {
      const airport = parser.push(line);
      if (airport) transaction.add(airport);
    }
    const last = parser.finish();
    if (last) transaction.add(last);
    const airports = transaction.commit();
    return {
      kind: 'imported',
      source,
      airports,
      milliseconds: Date.now() - started,
      issues: parser.issues,
    };
  } catch (error) {
    transaction.rollback();
    throw error;
  }
}
