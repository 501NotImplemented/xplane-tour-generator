import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AirportDatabase } from '../../database/airport-database';
import { OurAirportsDownload, downloadOurAirports, type FetchText } from '../ourairports-download';
import {
  importOurAirports,
  newestOurAirportsDirectory,
  readOurAirportsRegions,
} from '../ourairports-import';

let directory: string | undefined;
let database: AirportDatabase | undefined;
afterEach(() => {
  database?.close();
  database = undefined;
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

function temporary(): string {
  directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-oa-download-'));
  return directory;
}

const airportsHeader =
  'id,ident,type,name,latitude_deg,longitude_deg,elevation_ft,continent,iso_country,iso_region,municipality,scheduled_service,icao_code,iata_code,gps_code,local_code,home_link,wikipedia_link,keywords';
function airportsCsv(rows: number): string {
  const lines = [airportsHeader];
  for (let i = 0; i < rows; i += 1) {
    lines.push(`${i + 1},X${i},small_airport,Field ${i},50,30,0,EU,UA,UA-30,,no,,,,,,,`);
  }
  return `${lines.join('\n')}\n`;
}
function countriesCsv(rows: number): string {
  const lines = ['id,code,name,continent,wikipedia_link,keywords'];
  for (let i = 0; i < rows; i += 1) lines.push(`${i},C${i},Country ${i},EU,,`);
  return `${lines.join('\n')}\n`;
}

function regionsCsv(rows: number): string {
  const lines = ['id,code,local_code,name,continent,iso_country,wikipedia_link,keywords'];
  for (let i = 0; i < rows; i += 1) lines.push(`${i},C0-${i},${i},Region ${i},EU,C0,,`);
  return `${lines.join('\n')}\n`;
}

function fakeFetch(
  airports: string,
  countries: string,
  regions = regionsCsv(OurAirportsDownload.minimumRegions),
): FetchText {
  return async (url) =>
    url.endsWith(OurAirportsDownload.airports)
      ? airports
      : url.endsWith(OurAirportsDownload.regions)
        ? regions
        : countries;
}

// The importer reads a snapshot of the smallest size a download accepts:
// tens of thousands of rows into SQLite, which takes longer than vitest's
// 5 s on a busy machine.
const ImportTimeoutMs = 30_000;

describe('downloadOurAirports', () => {
  it(
    'stores a snapshot dated today that the importer reads',
    { timeout: ImportTimeoutMs },
    async () => {
      const target = path.join(temporary(), 'ourairports');
      const snapshot = await downloadOurAirports(target, {
        fetch: fakeFetch(
          airportsCsv(OurAirportsDownload.minimumAirports),
          countriesCsv(OurAirportsDownload.minimumCountries),
        ),
        today: new Date('2027-01-10T12:00:00Z'),
      });
      expect(snapshot.date).toBe('2027-01-10');

      database = AirportDatabase.open(path.join(directory ?? '', 'airports.sqlite'));
      expect(await importOurAirports(database, target)).toMatchObject({
        kind: 'imported',
        snapshot: '2027-01-10',
        airports: OurAirportsDownload.minimumAirports,
      });
      expect((await readOurAirportsRegions(target)).get('C0-1')).toBe('Region 1');
    },
  );

  it('keeps the previous snapshot when a download looks broken', async () => {
    const target = temporary();
    writeFileSync(path.join(target, 'snapshot.json'), '{"date":"2026-12-04"}');
    await expect(
      downloadOurAirports(target, { fetch: fakeFetch(airportsCsv(10), countriesCsv(300)) }),
    ).rejects.toThrow('has only 10 rows');
    await expect(
      downloadOurAirports(target, { fetch: fakeFetch('<html>Not found</html>', countriesCsv(1)) }),
    ).rejects.toThrow('lacks the columns');
    await expect(
      downloadOurAirports(target, {
        fetch: fakeFetch(
          airportsCsv(OurAirportsDownload.minimumAirports),
          countriesCsv(300),
          regionsCsv(5),
        ),
      }),
    ).rejects.toThrow('has only 5 rows');
    expect(readFileSync(path.join(target, 'snapshot.json'), 'utf8')).toBe('{"date":"2026-12-04"}');
    expect(existsSync(path.join(target, 'airports.csv.gz'))).toBe(false);
  });
});

describe('newestOurAirportsDirectory', () => {
  it('picks the folder with the newest snapshot, the later one on a tie', async () => {
    const root = temporary();
    const shipped = path.join(root, 'shipped');
    const downloaded = path.join(root, 'downloaded');
    const writeSnapshot = (folder: string, date: string) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, 'snapshot.json'), JSON.stringify({ date }));
    };
    writeSnapshot(shipped, '2026-12-04');
    expect(await newestOurAirportsDirectory([shipped, downloaded])).toBe(shipped);
    writeSnapshot(downloaded, '2027-01-10');
    expect(await newestOurAirportsDirectory([shipped, downloaded])).toBe(downloaded);
    writeSnapshot(shipped, '2027-02-01');
    expect(await newestOurAirportsDirectory([shipped, downloaded])).toBe(shipped);
    writeSnapshot(downloaded, '2027-02-01');
    expect(await newestOurAirportsDirectory([shipped, downloaded])).toBe(downloaded);
  });
});
