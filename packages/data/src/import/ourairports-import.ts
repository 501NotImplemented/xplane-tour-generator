/**
 * Imports the OurAirports snapshot the application ships with
 * (data/ourairports/ in the repository): only when its date differs from
 * the one in the database. The airports are matched to apt.dat afterwards,
 * by `AirportDatabase.finishRefresh`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { AirportDatabase } from '../database/airport-database';
import {
  readOurAirports,
  readOurCountries,
  type OurAirportsSnapshot,
} from '../ourairports/ourairports';

export const OurAirportsSnapshotFile = 'snapshot.json';

export type OurAirportsImportResult =
  | { readonly kind: 'unchanged'; readonly snapshot: string }
  | {
      readonly kind: 'imported';
      readonly snapshot: string;
      readonly airports: number;
      readonly countries: number;
      readonly milliseconds: number;
    };

export async function importOurAirports(
  database: AirportDatabase,
  directory: string,
): Promise<OurAirportsImportResult> {
  const snapshot = JSON.parse(
    await readFile(path.join(directory, OurAirportsSnapshotFile), 'utf8'),
  ) as OurAirportsSnapshot;
  if (typeof snapshot.date !== 'string' || snapshot.date === '') {
    throw new Error(`${OurAirportsSnapshotFile} has no date`);
  }
  if (database.ourAirportsSnapshot() === snapshot.date) {
    return { kind: 'unchanged', snapshot: snapshot.date };
  }

  const started = Date.now();
  const airports = readOurAirports(await readText(path.join(directory, snapshot.files.airports)));
  const countries = readOurCountries(
    await readText(path.join(directory, snapshot.files.countries)),
  );
  if (airports.length === 0) throw new Error('The OurAirports snapshot has no airports');
  database.replaceOurAirports(snapshot.date, airports, countries);
  return {
    kind: 'imported',
    snapshot: snapshot.date,
    airports: airports.length,
    countries: countries.length,
    milliseconds: Date.now() - started,
  };
}

/** A CSV file, gzip-compressed when its name ends in .gz. */
async function readText(file: string): Promise<string> {
  const bytes = await readFile(file);
  return (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8');
}
