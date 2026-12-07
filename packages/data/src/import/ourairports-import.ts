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
  readOurRegions,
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

/** The snapshot description of a folder, or undefined when it has none. */
export async function readOurAirportsSnapshot(
  directory: string,
): Promise<OurAirportsSnapshot | undefined> {
  let text: string;
  try {
    text = await readFile(path.join(directory, OurAirportsSnapshotFile), 'utf8');
  } catch {
    return undefined;
  }
  const snapshot = JSON.parse(text) as OurAirportsSnapshot;
  if (typeof snapshot.date !== 'string' || snapshot.date === '') {
    throw new Error(`${OurAirportsSnapshotFile} in ${directory} has no date`);
  }
  return snapshot;
}

/**
 * Of the folders that hold a snapshot (the shipped one, a downloaded one),
 * the one with the newest date. On a tie the later folder wins: a download
 * made on the day of the shipped snapshot is at least as fresh.
 */
export async function newestOurAirportsDirectory(
  directories: readonly string[],
): Promise<string | undefined> {
  let best: { directory: string; date: string } | undefined;
  for (const directory of directories) {
    const snapshot = await readOurAirportsSnapshot(directory);
    if (snapshot && (best === undefined || snapshot.date >= best.date)) {
      best = { directory, date: snapshot.date };
    }
  }
  return best?.directory;
}

export async function importOurAirports(
  database: AirportDatabase,
  directory: string,
): Promise<OurAirportsImportResult> {
  const snapshot = await readOurAirportsSnapshot(directory);
  if (snapshot === undefined) throw new Error(`No ${OurAirportsSnapshotFile} in ${directory}`);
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

/**
 * The region names of a snapshot (ISO 3166-2 code to English name), empty
 * when the snapshot has no regions file. They are small and only labels, so
 * they are read into memory rather than the database.
 */
export async function readOurAirportsRegions(
  directory: string,
): Promise<ReadonlyMap<string, string>> {
  const snapshot = await readOurAirportsSnapshot(directory);
  if (snapshot?.files.regions === undefined) return new Map();
  const regions = readOurRegions(await readText(path.join(directory, snapshot.files.regions)));
  return new Map(regions.map((region) => [region.code, region.name]));
}

/** A CSV file, gzip-compressed when its name ends in .gz. */
async function readText(file: string): Promise<string> {
  const bytes = await readFile(file);
  return (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8');
}
