// Runs against a real SQLite database in a temporary folder.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AirportMapFlag } from '@xtour/core';
import type { AptAirport } from '../../apt-dat/apt-dat-types';
import type { OurAirport } from '../../ourairports/ourairports';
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
  kind: 'global',
  path: 'C:/X-Plane 12/apt.dat',
  packName: 'Global Airports',
  priority: 1,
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
    guiLabel: null,
    runways: [],
    startLocations: [],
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
  startLocations: [
    {
      name: 'Stand 12',
      type: 'gate',
      aircraftTypes: 'jets|turboprops',
      latitude: 50.401,
      longitude: 30.45,
      headingDegrees: 180,
    },
  ],
  frequencies: [{ kind: 'tower', megahertz: 118.125, name: 'ZHULIANY TWR' }],
});

/** Imports one source and finishes the refresh with the given sources present. */
function importAll(
  target: AirportDatabase,
  airports: readonly AptAirport[],
  from = source,
  present: readonly DataSourceFile[] = [from],
) {
  const transaction = target.beginImport(from);
  for (const item of airports) transaction.add(item);
  const count = transaction.commit();
  target.finishRefresh(present);
  return count;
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

  it('set aside a database made by a newer version and build a new one', () => {
    openDatabase();
    const file = path.join(directory ?? '', 'airports.sqlite');
    database?.close();
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA user_version = 9999');
    raw.close();
    database = AirportDatabase.open(file);
    expect(database.airportCount()).toBe(0);
    expect(
      readdirSync(directory ?? '').some((name) => name.startsWith('airports.sqlite.newer-')),
    ).toBe(true);
    const reopened = new DatabaseSync(file);
    expect(userVersion(reopened)).toBe(Migrations.at(-1)?.version);
    reopened.close();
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

  it('lists where a flight can start: ramps, then runway ends without helipads', () => {
    const db = openDatabase();
    importAll(db, [zhuliany]);
    expect(db.airportStarts('UKKK')).toEqual({
      ident: 'UKKK',
      ramps: [{ name: 'Stand 12', type: 'gate', aircraftTypes: 'jets|turboprops' }],
      runways: ['08', '26'],
    });
    expect(db.airportStarts('XXXX')).toBeUndefined();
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

  describe('custom scenery', () => {
    const pack = (packName: string, priority: number): DataSourceFile => ({
      kind: 'custom',
      path: `C:/X-Plane 12/Custom Scenery/${packName}/Earth nav data/apt.dat`,
      packName,
      priority,
      sizeBytes: 10,
      modifiedMs: 1,
    });
    const globalFile = { ...source, priority: 1 };
    const egelsbach = pack('EDFE Egelsbach', 0);
    const belowGlobal = pack('EDFE Old', 2);
    const contents = new Map<DataSourceFile, AptAirport[]>([
      [globalFile, [airport('EDFE', 'Frankfurt-Egelsbach'), airport('UKKK', 'Zhuliany')]],
      [egelsbach, [airport('EDFE', 'Egelsbach (custom)')]],
      [belowGlobal, [airport('EDFE', 'Egelsbach (old)'), airport('XNEW', 'Only In Old Pack')]],
    ]);

    function importScenery(db: AirportDatabase, present: readonly DataSourceFile[]) {
      for (const from of present) {
        const transaction = db.beginImport(from);
        for (const item of contents.get(from) ?? []) transaction.add(item);
        transaction.commit();
      }
      db.finishRefresh(present);
    }

    it('uses the airport of the highest pack, as X-Plane does', () => {
      const db = openDatabase();
      importScenery(db, [egelsbach, globalFile, belowGlobal]);
      expect(db.airport('EDFE')?.name).toBe('Egelsbach (custom)');
      expect(db.airport('EDFE')?.sceneryPacks.map((item) => item.packName)).toEqual([
        'EDFE Egelsbach',
        'Global Airports',
        'EDFE Old',
      ]);
      expect(db.search('egelsbach').map((found) => found.name)).toEqual(['Egelsbach (custom)']);
      expect(db.airportCount()).toBe(3);
    });

    it('lets the global data win over a pack listed below it', () => {
      const db = openDatabase();
      importScenery(db, [globalFile, belowGlobal]);
      expect(db.airport('EDFE')?.name).toBe('Frankfurt-Egelsbach');
      expect(db.airport('XNEW')?.name).toBe('Only In Old Pack');
    });

    it('marks airports a custom pack has as installed scenery', () => {
      const db = openDatabase();
      importScenery(db, [egelsbach, globalFile]);
      expect(db.airport('EDFE')?.installedScenery).toBe(true);
      expect(db.airport('UKKK')?.installedScenery).toBe(false);
    });

    it('tells Gateway 3D scenery apart from installed custom scenery', () => {
      const db = openDatabase();
      importAll(db, [airport('ENRM', 'Rørvik Ryum', { guiLabel: '3D' }), airport('X2D', 'Flat')]);
      expect(db.airport('ENRM')).toMatchObject({ installedScenery: false, gateway3d: true });
      expect(db.airport('X2D')).toMatchObject({ installedScenery: false, gateway3d: false });
    });

    it('follows a new pack order without importing again', () => {
      const db = openDatabase();
      importScenery(db, [egelsbach, globalFile]);
      db.finishRefresh([
        { ...globalFile, priority: 0 },
        { ...egelsbach, priority: 1 },
      ]);
      expect(db.airport('EDFE')?.name).toBe('Frankfurt-Egelsbach');
    });

    it('forgets a removed or disabled pack and its airports', () => {
      const db = openDatabase();
      importScenery(db, [egelsbach, globalFile, belowGlobal]);
      expect(db.finishRefresh([globalFile])).toEqual({ removedSources: 2 });
      expect(db.airport('EDFE')?.name).toBe('Frankfurt-Egelsbach');
      expect(db.airport('EDFE')?.installedScenery).toBe(false);
      expect(db.airport('XNEW')).toBeUndefined();
      expect(db.search('only in old')).toEqual([]);
    });
  });

  describe('OurAirports', () => {
    const kyiv: OurAirport = {
      id: 6000,
      ident: 'UKKK',
      type: 'medium_airport',
      name: 'Kyiv International Airport (Zhuliany)',
      latitude: 50.4019,
      longitude: 30.4497,
      isoCountry: 'UA',
      isoRegion: 'UA-30',
      municipality: 'Kyiv',
      scheduledService: true,
      icaoCode: 'UKKK',
      iataCode: 'IEV',
      gpsCode: 'UKKK',
      localCode: null,
      keywords: 'Міжнародний аеропорт "Київ", Kiev',
      wikipediaLink: 'https://en.wikipedia.org/wiki/Kyiv_International_Airport_(Zhuliany)',
    };
    const ukraine = { code: 'UA', name: 'Ukraine', continent: 'EU', keywords: null };

    it('adds the type, other names and country of the matched entry', () => {
      const db = openDatabase();
      db.replaceOurAirports('2026-12-04', [kyiv], [ukraine]);
      importAll(db, [
        { ...zhuliany, position: { latitude: 50.4019, longitude: 30.45 } },
        airport('XUA1', 'Field Without Country', {
          countryCode: null,
          countryName: null,
          position: { latitude: 50.5, longitude: 30.45 },
        }),
      ]);
      expect(db.ourAirportsSnapshot()).toBe('2026-12-04');
      expect(db.airport('UKKK')).toMatchObject({
        name: 'Zhuliany',
        airportType: 'medium_airport',
        scheduledService: true,
        isoCountry: 'UA',
        isoRegion: 'UA-30',
      });
      expect(db.search('київ').map((found) => found.ident)).toEqual(['UKKK']);
      expect(db.search('kyiv intern')[0]?.ident).toBe('UKKK');
      expect(db.airport('XUA1')).toMatchObject({
        isoCountry: 'UA',
        countryName: 'Ukraine',
        airportType: null,
      });
    });

    it('matches every airport again after a new snapshot', () => {
      const db = openDatabase();
      importAll(db, [{ ...zhuliany, position: { latitude: 50.4019, longitude: 30.45 } }]);
      expect(db.airport('UKKK')?.airportType).toBeNull();
      db.replaceOurAirports('2026-12-04', [kyiv], [ukraine]);
      db.finishRefresh([source]);
      expect(db.airport('UKKK')?.airportType).toBe('medium_airport');
      expect(db.search('київ').map((found) => found.ident)).toEqual(['UKKK']);
    });
  });

  describe('filters', () => {
    const runway = (lengthMeters: number, surface: 'asphalt' | 'grass' | 'water') => ({
      kind: surface === 'water' ? ('water' as const) : ('land' as const),
      name: '09/27',
      lengthMeters,
      widthMeters: 30,
      surface,
      surfaceCode: 1,
      ends: [
        { number: '09', latitude: 50, longitude: 30, displacedThresholdMeters: 0 },
        { number: '27', latitude: 50, longitude: 30.01, displacedThresholdMeters: 0 },
      ],
    });
    const fields = [
      airport('XBIG', 'Field Big', { runways: [runway(3000, 'asphalt'), runway(800, 'grass')] }),
      airport('XGRS', 'Field Grass', { runways: [runway(1200, 'grass')] }),
      airport('XSEA', 'Field Lake', { kind: 'seaplane-base', runways: [runway(2000, 'water')] }),
      airport('XHEL', 'Field Pad', { kind: 'heliport' }),
      airport('XOLD', 'Field Closed', { closed: true, runways: [runway(2500, 'asphalt')] }),
      airport('XINS', 'Field Scenery', { guiLabel: '3D', runways: [runway(600, 'asphalt')] }),
    ];
    const idents = (found: { ident: string }[]) => found.map((item) => item.ident).sort();

    it('narrow search words by kind, surface, length, openness and scenery', () => {
      const db = openDatabase();
      importAll(db, fields);
      expect(idents(db.search('field', { kinds: ['heliport', 'seaplane-base'] }))).toEqual([
        'XHEL',
        'XSEA',
      ]);
      expect(idents(db.search('field', { surfaces: ['grass'] }))).toEqual(['XBIG', 'XGRS']);
      // Both on one runway: XBIG's grass runway is only 800 m.
      expect(idents(db.search('field', { surfaces: ['grass'], minRunwayMeters: 1000 }))).toEqual([
        'XGRS',
      ]);
      expect(idents(db.search('field', { minRunwayMeters: 2000, openOnly: true }))).toEqual([
        'XBIG',
        'XSEA',
      ]);
      // XINS is Gateway 3D, not a custom pack.
      expect(idents(db.search('field', { installedOnly: true }))).toEqual([]);
      expect(db.search('XBIG', { kinds: ['heliport'] })).toEqual([]);
    });

    it('give the generator every airport, seaplane bases and heliports too, runways with their kind', () => {
      const db = openDatabase();
      importAll(db, fields);
      const pool = db.generatorPool();
      expect(idents(pool)).toEqual(['XBIG', 'XGRS', 'XHEL', 'XINS', 'XOLD', 'XSEA']);
      const big = pool.find((item) => item.ident === 'XBIG');
      expect(big?.runways).toEqual(
        expect.arrayContaining([
          { lengthMeters: 3000, surface: 'asphalt', kind: 'land' },
          { lengthMeters: 800, surface: 'grass', kind: 'land' },
        ]),
      );
      expect(pool.find((item) => item.ident === 'XSEA')?.kind).toBe('seaplane-base');
      expect(pool.find((item) => item.ident === 'XOLD')?.closed).toBe(true);
      expect(pool.find((item) => item.ident === 'XINS')).toMatchObject({
        installedScenery: false,
        gateway3d: true,
      });
    });

    it('give every airport that passes them to the map, with flags', () => {
      const db = openDatabase();
      importAll(db, fields);
      const points = db.mapPoints({ surfaces: ['asphalt'] });
      expect(points.map((point) => point[0]).sort()).toEqual(['XBIG', 'XINS', 'XOLD']);
      expect(points.find((point) => point[0] === 'XOLD')).toEqual([
        'XOLD',
        30,
        50,
        'land',
        1,
        2500,
        null,
      ]);
      expect(points.find((point) => point[0] === 'XINS')?.[4]).toBe(AirportMapFlag.gateway3d);
      expect(db.mapPoints()).toHaveLength(fields.length);
    });

    it('list airports by filters alone, longest runway first', () => {
      const db = openDatabase();
      importAll(db, fields);
      expect(db.search('', {})).toEqual([]);
      expect(db.search('', { surfaces: ['asphalt'] }).map((item) => item.ident)).toEqual([
        'XBIG',
        'XINS',
        'XOLD',
      ]);
    });

    it('filter by country, type and airline service from OurAirports', () => {
      const db = openDatabase();
      db.replaceOurAirports(
        '2026-12-04',
        [
          {
            id: 1,
            ident: 'XBIG',
            type: 'large_airport',
            name: 'Big',
            latitude: 50,
            longitude: 30,
            isoCountry: 'UA',
            isoRegion: null,
            municipality: null,
            scheduledService: true,
            icaoCode: null,
            iataCode: null,
            gpsCode: null,
            localCode: null,
            keywords: null,
            wikipediaLink: null,
          },
        ],
        [],
      );
      importAll(db, [
        fields[0] as AptAirport,
        airport('XFAR', 'Field Far', { position: { latitude: -30, longitude: 30 } }),
      ]);
      expect(idents(db.search('field', { countries: ['UA'] }))).toEqual(['XBIG']);
      expect(idents(db.search('', { types: ['large_airport'] }))).toEqual(['XBIG']);
      expect(idents(db.search('', { scheduledOnly: true }))).toEqual(['XBIG']);
      expect(db.search('', { countries: ['PL'] })).toEqual([]);
      // XFAR is too far from any OurAirports entry to get a country.
      expect(db.countries()).toEqual([{ code: 'UA', name: 'UA', airportCount: 1 }]);
    });
    it('puts an airliner airport before a helipad named after the city', () => {
      const db = openDatabase();
      db.replaceOurAirports(
        '2026-12-04',
        [
          {
            id: 6000,
            ident: 'UKKK',
            type: 'medium_airport',
            name: 'Kyiv International Airport (Zhuliany)',
            latitude: 50.4019,
            longitude: 30.4497,
            isoCountry: 'UA',
            isoRegion: null,
            municipality: 'Kyiv',
            scheduledService: true,
            icaoCode: 'UKKK',
            iataCode: 'IEV',
            gpsCode: 'UKKK',
            localCode: null,
            keywords: null,
            wikipediaLink: null,
          },
        ],
        [],
      );
      importAll(db, [
        airport('XUK5D', 'Kyiv Challenge Heliport', {
          position: { latitude: 50.45, longitude: 30.52 },
        }),
        airport('UKKK', 'Zhuliany', { position: { latitude: 50.4019, longitude: 30.4497 } }),
      ]);
      expect(idents(db.search('kyiv'))).toEqual(['UKKK', 'XUK5D']);
    });
  });

  it('keeps the first of two airports with the same ident', () => {
    const db = openDatabase();
    expect(importAll(db, [airport('DUPE', 'First'), airport('DUPE', 'Second')])).toBe(1);
    expect(db.airport('DUPE')?.name).toBe('First');
  });
});

describe('scenery folders', () => {
  const folder = 'D:/Downloads/Scenery';
  const file = (name: string, idents: readonly string[], problem: 'broken' | null = null) => ({
    path: `${folder}/${name}.zip`,
    sizeBytes: 10,
    modifiedMs: 1,
    problem,
    packs:
      idents.length === 0
        ? []
        : [
            {
              packName: name,
              innerPath: `${name}/Earth nav data/apt.dat`,
              airports: idents.map((ident) => airport(ident, `${name} ${ident}`)),
            },
          ],
  });
  const globalAirports = (db: AirportDatabase): void => {
    const run = db.beginImport(source);
    run.add(zhuliany);
    run.commit();
  };

  it('adds airports X-Plane lacks, and never replaces the ones it has', () => {
    const db = openDatabase();
    globalAirports(db);
    db.replaceSceneryFolder(folder, '2026-12-25T00:00:00Z', [file('Kyiv', ['UKKK', 'XNEW'])], []);
    expect(db.airport('UKKK')).toMatchObject({
      name: 'Zhuliany',
      sceneryFolder: true,
      installedScenery: false,
    });
    expect(db.airport('UKKK')?.notInXPlane).toBeUndefined();
    expect(db.airport('UKKK')?.sceneryPacks).toEqual([
      { packName: 'Global Airports', kind: 'global' },
      { packName: 'Kyiv', kind: 'available', file: `${folder}/Kyiv.zip` },
    ]);
    expect(db.airport('XNEW')).toMatchObject({ sceneryFolder: true, notInXPlane: true });
    expect(db.airportCount()).toBe(1);
    expect(db.generatorPool().find((each) => each.ident === 'XNEW')?.notInXPlane).toBe(true);
    const flags = new Map(db.mapPoints().map((point) => [point[0], point[4]]));
    expect((flags.get('XNEW') ?? 0) & AirportMapFlag.notInXPlane).not.toBe(0);
    expect((flags.get('UKKK') ?? 0) & AirportMapFlag.toInstall).not.toBe(0);
    expect(
      db
        .search('', { toInstallOnly: true })
        .map((each) => each.ident)
        .sort(),
    ).toEqual(['UKKK', 'XNEW']);
  });

  it('reports packs, duplicates, problems and files without airports', () => {
    const db = openDatabase();
    globalAirports(db);
    db.replaceSceneryFolder(
      folder,
      '2026-12-25T00:00:00Z',
      [file('A', ['XNEW']), file('B', ['XNEW']), file('Bad', [], 'broken'), file('Trees', [])],
      [],
    );
    const report = db.sceneryFolder(folder);
    expect(report?.files).toBe(4);
    expect(report?.airports).toMatchObject([
      {
        ident: 'XNEW',
        inXPlane: false,
        installed: false,
        packs: [{ packName: 'A' }, { packName: 'B' }],
      },
    ]);
    expect(report?.problems).toEqual([{ file: `${folder}/Bad.zip`, problem: 'broken' }]);
    expect(report?.withoutAirports).toEqual([`${folder}/Trees.zip`]);
    expect(db.sceneryToInstall(['XNEW', 'UKKK', 'XNEW'])).toMatchObject([
      { ident: 'XNEW', inXPlane: false, packs: [{ packName: 'A' }, { packName: 'B' }] },
    ]);
  });

  it('keeps unchanged files, drops the ones gone, and forgets a folder whole', () => {
    const db = openDatabase();
    globalAirports(db);
    db.replaceSceneryFolder(folder, '1', [file('A', ['XAAA']), file('B', ['XBBB'])], []);
    db.replaceSceneryFolder(folder, '2', [file('C', ['XCCC'])], [`${folder}/A.zip`]);
    expect(db.sceneryFolder(folder)?.airports.map((each) => each.ident)).toEqual(['XAAA', 'XCCC']);
    expect(db.airport('XBBB')).toBeUndefined();
    db.removeSceneryFolder(folder);
    expect(db.sceneryFolderPaths()).toEqual([]);
    expect(db.airport('XAAA')).toBeUndefined();
    expect(db.airport('UKKK')?.sceneryFolder).toBeUndefined();
  });

  it('counts scenery as installed once Custom Scenery has it, and survives a refresh', () => {
    const db = openDatabase();
    globalAirports(db);
    db.replaceSceneryFolder(folder, '1', [file('A', ['XNEW'])], []);
    const custom: DataSourceFile = {
      ...source,
      kind: 'custom',
      path: 'C:/X-Plane 12/Custom Scenery/A/apt.dat',
      packName: 'A',
      priority: 0,
    };
    const run = db.beginImport(custom);
    run.add(airport('XNEW', 'New'));
    run.commit();
    db.finishRefresh([source, custom]);
    expect(db.airport('XNEW')).toMatchObject({ installedScenery: true, sceneryFolder: true });
    expect(db.airport('XNEW')?.notInXPlane).toBeUndefined();
    expect(db.sceneryToInstall(['XNEW'])).toEqual([]);
    expect(db.sceneryFolder(folder)?.airports[0]).toMatchObject({
      installed: true,
      inXPlane: true,
    });
  });
});
