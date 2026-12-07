/**
 * "Update from OurAirports": downloads the current airports.csv,
 * countries.csv and regions.csv into a folder of the application's own, as a snapshot
 * dated today (same layout as the shipped one in data/ourairports). The
 * next refresh imports whichever snapshot is newer.
 *
 * The files are checked before anything is replaced: the expected header
 * columns, and a plausible number of rows, so a broken or truncated download
 * never replaces a working snapshot.
 */
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { parseCsv } from '../ourairports/csv';
import type { OurAirportsSnapshot } from '../ourairports/ourairports';
import { OurAirportsSnapshotFile } from './ourairports-import';

export const OurAirportsDownload = {
  baseUrl: 'https://davidmegginson.github.io/ourairports-data/',
  airports: 'airports.csv',
  countries: 'countries.csv',
  regions: 'regions.csv',
  timeoutMs: 120_000,
  /** The real file has over 80,000 rows; far fewer means a broken download. */
  minimumAirports: 50_000,
  minimumCountries: 200,
  /** The real file has nearly 4,000 rows. */
  minimumRegions: 3_000,
} as const;

const AirportColumns = [
  'id',
  'ident',
  'type',
  'name',
  'latitude_deg',
  'longitude_deg',
  'iso_country',
];
const CountryColumns = ['code', 'name', 'continent'];
const RegionColumns = ['code', 'name', 'iso_country'];
const IsoDateLength = 10;
const JsonIndent = 2;

export type FetchText = (url: string, signal: AbortSignal) => Promise<string>;

/** Node's fetch; a non-2xx answer is an error. */
export const fetchText: FetchText = async (url, signal) => {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
};

export async function downloadOurAirports(
  directory: string,
  options: { fetch?: FetchText; today?: Date } = {},
): Promise<OurAirportsSnapshot> {
  const get = options.fetch ?? fetchText;
  const signal = AbortSignal.timeout(OurAirportsDownload.timeoutMs);
  const [airports, countries, regions] = await Promise.all([
    get(OurAirportsDownload.baseUrl + OurAirportsDownload.airports, signal),
    get(OurAirportsDownload.baseUrl + OurAirportsDownload.countries, signal),
    get(OurAirportsDownload.baseUrl + OurAirportsDownload.regions, signal),
  ]);
  check(
    airports,
    OurAirportsDownload.airports,
    AirportColumns,
    OurAirportsDownload.minimumAirports,
  );
  check(
    countries,
    OurAirportsDownload.countries,
    CountryColumns,
    OurAirportsDownload.minimumCountries,
  );
  check(regions, OurAirportsDownload.regions, RegionColumns, OurAirportsDownload.minimumRegions);

  const snapshot: OurAirportsSnapshot = {
    date: (options.today ?? new Date()).toISOString().slice(0, IsoDateLength),
    files: {
      airports: `${OurAirportsDownload.airports}.gz`,
      countries: `${OurAirportsDownload.countries}.gz`,
      regions: `${OurAirportsDownload.regions}.gz`,
    },
  };
  await mkdir(directory, { recursive: true });
  // Data files first, the snapshot description last: an interrupted write
  // leaves the previous snapshot.json, which only names files it already had.
  await replaceFile(path.join(directory, snapshot.files.airports), gzipSync(airports));
  await replaceFile(path.join(directory, snapshot.files.countries), gzipSync(countries));
  await replaceFile(path.join(directory, `${OurAirportsDownload.regions}.gz`), gzipSync(regions));
  await replaceFile(
    path.join(directory, OurAirportsSnapshotFile),
    `${JSON.stringify({ ...snapshot, source: OurAirportsDownload.baseUrl }, null, JsonIndent)}\n`,
  );
  return snapshot;
}

function check(text: string, name: string, columns: readonly string[], minimumRows: number) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const header = rows[0] ?? [];
  const missing = columns.filter((column) => !header.includes(column));
  if (missing.length > 0) throw new Error(`${name} lacks the columns ${missing.join(', ')}`);
  const count = rows.length - 1;
  if (count < minimumRows) throw new Error(`${name} has only ${count} rows`);
}

async function replaceFile(file: string, content: string | Uint8Array): Promise<void> {
  const temporary = `${file}.download`;
  await writeFile(temporary, content);
  await rename(temporary, file);
}
