import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NavdataService } from '../navdata-service';

const silent = { info: () => undefined, warn: () => undefined };

const Fixes =
  'I\n1200 Version - data cycle 2406\n 50.0 10.3 WEST1 ENRT ZZ 2115159\n 50.0 11.0 EAST1 ENRT ZZ 2115159\n99\n';
const Airways = 'I\n1100 Version - data cycle 2406\nWEST1 ZZ 11 EAST1 ZZ 11 N 2 100 460 UL1\n99\n';
const Approach =
  'APPCH:010,I,I27, ,RW27,ZZ,P,G,G  M, ,   ,CF, , , , , ,      ,    ,    ,    ,    , ,     ,     ,     , ,   ,    ,   , , , , , ,0, ,S;\n';

async function navdataFolder(root: string, parts: readonly string[], cycle?: string) {
  const folder = path.join(root, ...parts);
  await mkdir(path.join(folder, 'CIFP'), { recursive: true });
  await writeFile(path.join(folder, 'earth_fix.dat'), Fixes);
  await writeFile(path.join(folder, 'earth_nav.dat'), 'I\n1200 Version\n99\n');
  await writeFile(path.join(folder, 'earth_awy.dat'), Airways);
  if (cycle !== undefined)
    await writeFile(path.join(folder, 'cycle_info.txt'), `AIRAC cycle    : ${cycle}\n`);
  return folder;
}

describe('NavdataService', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'xtour-navdata-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const service = () =>
    new NavdataService({
      xplaneRoot: () => root,
      indexFile: path.join(root, 'data', 'approaches.json'),
      logger: silent,
    });

  it('reads the update in Custom Data before X-Plane own data', async () => {
    await navdataFolder(root, ['Resources', 'default data']);
    const custom = await navdataFolder(root, ['Custom Data'], '2612');
    const navdata = service();
    expect(await navdata.folder()).toBe(custom);
    const db = await navdata.database();
    expect(db?.cycle).toBe('2612');
    expect(db?.airwayNodeCount).toBe(2);
  });

  it('falls back to X-Plane own CIFP and finds airports with approaches', async () => {
    const own = await navdataFolder(root, ['Resources', 'default data']);
    await writeFile(path.join(own, 'CIFP', 'AAAA.dat'), Approach);
    await writeFile(
      path.join(own, 'CIFP', 'BBBB.dat'),
      'RWY:RW09 ,+0000, ,00500;N50000000,E010000000,0000;\n',
    );
    const navdata = service();
    expect((await navdata.procedures('aaaa'))?.approaches.map((entry) => entry.name)).toEqual([
      'I27',
    ]);
    expect(await navdata.procedures('NONE')).toBeNull();
    await navdata.indexApproaches();
    expect([...(navdata.approachAirports() ?? [])]).toEqual(['AAAA']);
    const saved = JSON.parse(await readFile(path.join(root, 'data', 'approaches.json'), 'utf8'));
    expect(saved).toMatchObject({ cycle: '2406', airports: ['AAAA'] });
  });

  it('knows the codes of the airports in the navdata', async () => {
    const own = await navdataFolder(root, ['Resources', 'default data']);
    const navdata = service();
    expect(await navdata.loadAirportCodes()).toBeUndefined();
    await writeFile(
      path.join(own, 'earth_aptmeta.dat'),
      'I\n1210 Version - data cycle 2406\n\n' +
        'HSSK HS  15.590277778   32.553055556  1271 C  9700 I  7000    -1\n' +
        ' A79 PA  56.255000000 -158.775000000    50 C  2800 I 18000 FL180\n99\n',
    );
    expect([...((await navdata.loadAirportCodes()) ?? [])]).toEqual(['HSSK', 'A79']);
    expect(navdata.airportCodes()?.has('HSSK')).toBe(true);
  });

  it('has nothing without X-Plane', async () => {
    const navdata = new NavdataService({
      xplaneRoot: () => null,
      indexFile: path.join(root, 'approaches.json'),
      logger: silent,
    });
    expect(await navdata.database()).toBeUndefined();
    expect(await navdata.procedures('AAAA')).toBeNull();
  });
});
