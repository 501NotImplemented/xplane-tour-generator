import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AirportDatabase } from '../../database/airport-database';
import { DataSourceKind, importAptDat } from '../apt-dat-import';

let directory: string | undefined;
let database: AirportDatabase | undefined;
afterEach(() => {
  database?.close();
  database = undefined;
  if (directory) rmSync(directory, { recursive: true, force: true });
  directory = undefined;
});

const aptDat = (name: string) => `A
1200 test

1 557 0 0 UKKK ${name}
1302 datum_lat 50.401944444
1302 datum_lon 30.451944444
1 0 0 0 XNOP Nowhere
99
`;

describe('importAptDat', () => {
  it('imports a file, skips it while unchanged, and re-imports it when it changes', async () => {
    directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-import-'));
    database = AirportDatabase.open(path.join(directory, 'airports.sqlite'));
    const file = path.join(directory, 'apt.dat');
    writeFileSync(file, aptDat('Zhuliany'));
    const options = {
      sourceKind: DataSourceKind.global,
      packName: 'Global Airports',
      priority: 0,
    };

    const first = await importAptDat(database, file, options);
    expect(first).toMatchObject({
      kind: 'imported',
      airports: 1,
      issues: { withoutPosition: ['XNOP'], malformedRows: 0 },
    });
    expect((await importAptDat(database, file, options)).kind).toBe('unchanged');
    expect((await importAptDat(database, file, { ...options, force: true })).kind).toBe('imported');

    writeFileSync(file, aptDat('Kyiv Zhuliany'));
    const later = new Date(Date.now() + 60_000);
    utimesSync(file, later, later);
    expect((await importAptDat(database, file, options)).kind).toBe('imported');
    database.finishRefresh([{ path: file, packName: options.packName, priority: 0 }]);
    expect(database.airport('UKKK')?.name).toBe('Kyiv Zhuliany');
  });
});
