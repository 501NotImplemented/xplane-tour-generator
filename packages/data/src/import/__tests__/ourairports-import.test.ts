import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { AirportDatabase } from '../../database/airport-database';
import { importOurAirports, readOurAirportsRegions } from '../ourairports-import';

let directory: string | undefined;
let database: AirportDatabase | undefined;
afterEach(() => {
  database?.close();
  database = undefined;
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

const airportsCsv = `"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","continent","iso_country","iso_region","municipality","scheduled_service","icao_code","iata_code","gps_code","local_code","home_link","wikipedia_link","keywords"
6000,"UKLL","large_airport","Lviv Danylo Halytskyi International Airport",49.8125,23.9561,1071,"EU","UA","UA-46","Lviv","no","UKLL","LWO","UKLL","","","","Міжнародний аеропорт ""Львів"""
`;
const countriesCsv = `"id","code","name","continent","wikipedia_link","keywords"
302719,"UA","Ukraine","EU","",""
`;

function writeSnapshot(date: string) {
  writeFileSync(
    path.join(directory ?? '', 'snapshot.json'),
    JSON.stringify({ date, files: { airports: 'airports.csv.gz', countries: 'countries.csv' } }),
  );
}

describe('importOurAirports', () => {
  it('imports a snapshot once per date', async () => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-oa-'));
    database = AirportDatabase.open(path.join(directory, 'airports.sqlite'));
    writeFileSync(path.join(directory, 'airports.csv.gz'), gzipSync(airportsCsv));
    writeFileSync(path.join(directory, 'countries.csv'), countriesCsv);
    writeSnapshot('2026-12-04');

    expect(await importOurAirports(database, directory)).toMatchObject({
      kind: 'imported',
      snapshot: '2026-12-04',
      airports: 1,
      countries: 1,
    });
    expect(await importOurAirports(database, directory)).toEqual({
      kind: 'unchanged',
      snapshot: '2026-12-04',
    });
    writeSnapshot('2027-01-10');
    expect((await importOurAirports(database, directory)).kind).toBe('imported');
    expect(database.ourAirportsSnapshot()).toBe('2027-01-10');
  });
});

describe('readOurAirportsRegions', () => {
  it('reads the region names of a snapshot, none when it has no regions file', async () => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-oa-'));
    writeSnapshot('2026-12-04');
    expect((await readOurAirportsRegions(directory)).size).toBe(0);
    writeFileSync(
      path.join(directory, 'regions.csv.gz'),
      gzipSync(`"id","code","local_code","name","continent","iso_country","wikipedia_link","keywords"
1,"UA-46",46,"Lviv Oblast","EU","UA","",""
`),
    );
    writeFileSync(
      path.join(directory, 'snapshot.json'),
      JSON.stringify({
        date: '2026-12-04',
        files: {
          airports: 'airports.csv.gz',
          countries: 'countries.csv',
          regions: 'regions.csv.gz',
        },
      }),
    );
    expect(await readOurAirportsRegions(directory)).toEqual(new Map([['UA-46', 'Lviv Oblast']]));
  });
});
