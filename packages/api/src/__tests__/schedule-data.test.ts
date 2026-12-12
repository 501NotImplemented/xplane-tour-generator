import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { NoSchedulesError, ScheduleData } from '../schedule-data';

let directory: string;

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

type Row = readonly [string, string, string, string, string, string, string];

/** A schedule database as the program writes it. */
function scheduleDatabase(file: string, table: string, rows: readonly Row[]): void {
  const database = new DatabaseSync(file);
  database.exec(
    `CREATE TABLE "${table}" (Compagnies TEXT, ICAO_DEP TEXT, ICAO_ARR TEXT, Avion TEXT, Heure_DEP TEXT, Numero_Vol TEXT, Registration TEXT, Jours TEXT)`,
  );
  const insert = database.prepare(`INSERT INTO "${table}" VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`);
  for (const row of rows) insert.run(...row);
  database.close();
}

function airlineList(file: string): void {
  const database = new DatabaseSync(file);
  database.exec(
    'CREATE TABLE callsigns (nameAirline TEXT, codeIcaoAirline TEXT, codeIataAirline TEXT, nameCountry TEXT)',
  );
  database
    .prepare('INSERT INTO callsigns VALUES (?, ?, ?, ?)')
    .run('Grid Air', 'GRD', 'GR', 'Ukraine');
  database.close();
}

const main: readonly Row[] = [
  ['Grid Air', 'UKKK', 'UKLL', 'Antonov An-24', '07:10', 'GRD101', 'Lundi'],
  ['Grid Air', 'UKKK', 'UKLL', 'Antonov An-24', '07:10', 'GRD101', 'Jeudi'],
  ['Grid Air', 'UKLL', 'UKKK', 'Antonov An-24', '11:30', 'GRD102', 'Lundi'],
  ['Lviv Hops', 'UKLL', 'UKLI', 'Cessna 208', '9:00', 'LVH1', 'Mardi'],
];
const radar: readonly Row[] = [
  ['Grid Air', 'UKKK', 'UKOO', 'Antonov An-24', '08:00', 'GRD900', 'Mardi'],
  ['Night Freight', 'UKBB', 'EPWA', 'Boeing 737', '02:40', '5X77', 'Samedi'],
  ['General Aviation', 'UKKK', 'UKKM', 'Cessna 172', '10:00', 'URABC', 'Samedi'],
];

describe('ScheduleData', () => {
  it("reads the program's archive: airlines coded, counted and their flights kept", async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-schedules-test-'));
    const build = path.join(directory, 'build');
    await import('node:fs/promises').then((fs) => fs.mkdir(build));
    scheduleDatabase(path.join(build, 'Database.db'), 'Database', main);
    scheduleDatabase(path.join(build, 'Database_Flight_Radar.db'), 'Database_Flight_Radar', radar);
    airlineList(path.join(build, 'callsigns.db'));
    const entry = async (name: string) => new Uint8Array(await readFile(path.join(build, name)));
    const archive = path.join(directory, 'Random Flight Database.zip');
    await writeFile(
      archive,
      zipSync({
        'Random Flight Database/Database.db': await entry('Database.db'),
        'Random Flight Database/Database_Flight_Radar.db': await entry('Database_Flight_Radar.db'),
        'Random Flight Database/callsigns.db': await entry('callsigns.db'),
        'Random Flight Database/airplane.png': new Uint8Array([1, 2, 3]),
      }),
    );

    const data = new ScheduleData(
      path.join(directory, 'data'),
      () => new Date('2026-12-12T08:00:00Z'),
    );
    expect(await data.list()).toBeUndefined();
    const list = await data.import(archive);
    expect(list.file).toBe('Random Flight Database.zip');
    expect(list.airlines.map((airline) => [airline.code, airline.name])).toEqual([
      ['GRD', 'Grid Air'],
      ['LVH', 'Lviv Hops'],
      ['Z001', 'Night Freight'],
    ]);
    // Grid Air's flights come from the first database only.
    expect(list.airlines[0]).toMatchObject({
      iata: 'GR',
      country: 'Ukraine',
      flights: 2,
      routes: 1,
    });
    expect(await data.flights('grd')).toEqual([
      {
        flightNumber: 'GRD101',
        from: 'UKKK',
        to: 'UKLL',
        departs: '07:10',
        aircraft: 'Antonov An-24',
        days: [1, 4],
      },
      {
        flightNumber: 'GRD102',
        from: 'UKLL',
        to: 'UKKK',
        departs: '11:30',
        aircraft: 'Antonov An-24',
        days: [1],
      },
    ]);
    expect(await data.list()).toEqual(list);
  });

  it('reads one database alone, and says when a file has no schedules', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-schedules-test-'));
    const file = path.join(directory, 'Database.db');
    scheduleDatabase(file, 'Database', main);
    const data = new ScheduleData(path.join(directory, 'data'));
    expect((await data.import(file)).airlines.map((airline) => airline.code)).toEqual([
      'GRD',
      'LVH',
    ]);
    const other = path.join(directory, 'other.db');
    new DatabaseSync(other).close();
    await expect(data.import(other)).rejects.toThrow(NoSchedulesError);
    // The schedules read before stay.
    expect(await data.flights('LVH')).toHaveLength(1);
  });
});
