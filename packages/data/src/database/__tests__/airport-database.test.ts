// Runs against a real SQLite database in a temporary folder.
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AptAirport } from '../../apt-dat/apt-dat-types';
import { AirportDatabase, type DataSourceFile } from '../airport-database';
import { Migrations, userVersion } from '../migrations';
import { DatabaseSync } from 'node:sqlite';

let directory: string | undefined;
let database: AirportDatabase | undefined;
afterEach(() => {
  database?.close();
  database = undefined;
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

function openDatabase(): AirportDatabase {
  directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-db-'));
  database = AirportDatabase.open(path.join(directory, 'airports.sqlite'));
  return database;
}

const source: DataSourceFile = {
  kind: 'apt.dat-global',
  path: 'C:/X-Plane 12/apt.dat',
  sizeBytes: 100,
  modifiedMs: 1,
};

function airport(ident: string, name: string, extra: Partial<AptAirport> = {}): AptAirport {
  return {
    ident,
    kind: 'land',
    name,
    elevationFeet: 500,
    position: { latitude: 50, longitude: 30 },
    icaoCode: null,
    iataCode: null,
    faaCode: null,
    localCode: null,
    countryCode: 'UKR',
    countryName: 'Ukraine',
    regionCode: null,
    state: null,
    city: null,
    closed: false,
    runways: [],
    frequencies: [],
    ...extra,
  };
}

const zhuliany = airport('UKKK', 'Zhuliany', {
  icaoCode: 'UKKK',
  iataCode: 'IEV',
  city: 'Kiev',
  runways: [
    {
      kind: 'land',
      name: '08/26',
      lengthMeters: 2310,
      widthMeters: 45,
      surface: 'concrete',
      surfaceCode: 2,
      ends: [
        { number: '08', latitude: 50.4, longitude: 30.43, displacedThresholdMeters: 0 },
        { number: '26', latitude: 50.4, longitude: 30.46, displacedThresholdMeters: 0 },
      ],
    },
    {
      kind: 'helipad',
      name: 'H1',
      lengthMeters: 20,
      widthMeters: 20,
      surface: 'concrete',
      surfaceCode: 2,
      ends: [{ number: 'H1', latitude: 50.4, longitude: 30.44, displacedThresholdMeters: 0 }],
    },
  ],
  frequencies: [{ kind: 'tower', megahertz: 118.125, name: 'ZHULIANY TWR' }],
});

function importAll(target: AirportDatabase, airports: readonly AptAirport[], from = source) {
  const transaction = target.beginImport(from);
  for (const item of airports) transaction.add(item);
  return transaction.commit();
}

describe('migrations', () => {
  it('bring a new database to the newest version, once', () => {
    openDatabase();
    const file = path.join(directory ?? '', 'airports.sqlite');
    database?.close();
    database = AirportDatabase.open(file); // a second open must not re-run them
    const raw = new DatabaseSync(file);
    expect(userVersion(raw)).toBe(Migrations.at(-1)?.version);
    raw.close();
  });
});

describe('AirportDatabase', () => {
  it('stores an airport with its runways and frequencies', () => {
    const db = openDatabase();
    expect(importAll(db, [zhuliany])).toBe(1);
    expect(db.airport('UKKK')).toMatchObject({
      name: 'Zhuliany',
      iataCode: 'IEV',
      elevationFeet: 500,
      longestRunwayMeters: 2310,
      runways: [
        { kind: 'helipad', name: 'H1' },
        { kind: 'land', name: '08/26', lengthMeters: 2310, surface: 'concrete' },
      ],
      frequencies: [{ kind: 'tower', megahertz: 118.125 }],
    });
    expect(db.airport('NONE')).toBeUndefined();
  });

  it('finds an airport by any of its codes, the exact code first', () => {
    const db = openDatabase();
    importAll(db, [airport('IEVX', 'Ievlevo'), zhuliany]);
    expect(db.search('iev').map((found) => found.ident)).toEqual(['UKKK', 'IEVX']);
    expect(db.search('UKKK')[0]?.ident).toBe('UKKK');
  });

  it('finds by the start of every word of a name, city or country', () => {
    const db = openDatabase();
    importAll(db, [
      zhuliany,
      airport('ENRM', 'Rørvik Ryum', { countryCode: 'NOR', countryName: 'Norway' }),
    ]);
    expect(db.search('zhul').map((found) => found.ident)).toEqual(['UKKK']);
    expect(db.search('kiev zhu').map((found) => found.ident)).toEqual(['UKKK']);
    expect(db.search('rorvik').map((found) => found.ident)).toEqual(['ENRM']);
    expect(db.search('RØRV').map((found) => found.ident)).toEqual(['ENRM']);
    expect(db.search('norw')[0]?.ident).toBe('ENRM');
    expect(db.search('  ')).toEqual([]);
    expect(db.search('"; DROP TABLE airports; --')).toEqual([]);
  });

  it('finds Cyrillic names', () => {
    const db = openDatabase();
    importAll(db, [airport('UKXX', 'Київ Жуляни')]);
    expect(db.search('жул').map((found) => found.ident)).toEqual(['UKXX']);
    expect(db.search('КИЇВ').map((found) => found.ident)).toEqual(['UKXX']);
  });

  it('lists closed airports after open ones', () => {
    const db = openDatabase();
    importAll(db, [airport('XOLD', 'Field One', { closed: true }), airport('XNEW', 'Field Two')]);
    expect(db.search('field').map((found) => found.ident)).toEqual(['XNEW', 'XOLD']);
  });

  it('replaces a source on re-import and remembers what it imported', () => {
    const db = openDatabase();
    importAll(db, [zhuliany, airport('UKLL', 'Lviv')]);
    expect(db.isImported(source)).toBe(true);
    expect(db.isImported({ ...source, modifiedMs: 2 })).toBe(false);

    importAll(db, [airport('UKLL', 'Lviv Intl')], { ...source, modifiedMs: 2 });
    expect(db.airportCount()).toBe(1);
    expect(db.airport('UKKK')).toBeUndefined();
    expect(db.search('zhul')).toEqual([]);
    expect(db.search('lviv')[0]?.name).toBe('Lviv Intl');
  });

  it('keeps the old data when an import is rolled back', () => {
    const db = openDatabase();
    importAll(db, [zhuliany]);
    const transaction = db.beginImport({ ...source, modifiedMs: 2 });
    transaction.add(airport('UKLL', 'Lviv'));
    transaction.rollback();
    expect(db.airport('UKKK')?.name).toBe('Zhuliany');
    expect(db.airport('UKLL')).toBeUndefined();
    expect(db.isImported(source)).toBe(true);
  });

  it('keeps the first of two airports with the same ident', () => {
    const db = openDatabase();
    expect(importAll(db, [airport('DUPE', 'First'), airport('DUPE', 'Second')])).toBe(1);
    expect(db.airport('DUPE')?.name).toBe('First');
  });
});
