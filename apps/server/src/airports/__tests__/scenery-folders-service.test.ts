// Real ZIP files and a real database in a temporary folder.
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { SceneryFolderState } from '@xtour/core';
import { AirportDatabase } from '@xtour/data';
import type { Logger } from '../../logging';
import { SceneryFolderErrorCode, SceneryFoldersService } from '../scenery-folders-service';

let root: string;
let folder: string;
let database: AirportDatabase;
let chosen: readonly string[];
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'xtour-folders-'));
  folder = path.join(root, 'Scenery');
  mkdirSync(folder);
  database = AirportDatabase.open(path.join(root, 'airports.sqlite'));
  chosen = [];
});
afterEach(() => {
  database.close();
  rmSync(root, { recursive: true, force: true });
});

const aptDat = (ident: string): string =>
  [
    'I',
    '1200 Version',
    '',
    `1 500 0 0 ${ident} Field ${ident}`,
    '100 30.00 1 0 0.25 0 0 0 08 34.10 -118.40 0 0 0 0 0 0 26 34.10 -118.38 0 0 0 0 0 0',
    '99',
  ].join('\n');
const pack = (name: string, ident: string): void =>
  writeFileSync(
    path.join(folder, `${name}.zip`),
    zipSync({ [`${name}/Earth nav data/apt.dat`]: strToU8(aptDat(ident)) }),
  );

const silent = { info() {}, warn() {}, error() {} } as unknown as Logger;
function service(): SceneryFoldersService {
  return new SceneryFoldersService({
    folders: () => chosen,
    saveFolders: async (folders) => {
      chosen = folders;
    },
    database: { read: (work) => work(database), write: async (work) => work(database) },
    tools: () => [],
    onChanged: () => undefined,
    now: () => new Date('2026-12-25T00:00:00Z'),
    logger: silent,
  });
}

describe('SceneryFoldersService', () => {
  it('reads a chosen folder in the background and remembers the choice', async () => {
    pack('A', 'XAAA');
    writeFileSync(path.join(folder, 'bad.zip'), 'a download that was cut short, no ZIP at all');
    const folders = service();
    expect((await folders.add(folder)).scanning?.path).toBe(folder);
    await folders.settled();
    const status = await folders.status();
    expect(chosen).toEqual([folder]);
    expect(status.scanning).toBeNull();
    expect(status.folders[0]).toMatchObject({
      state: SceneryFolderState.ready,
      files: 2,
      airports: [{ ident: 'XAAA', inXPlane: false }],
      problems: [{ problem: 'broken' }],
    });
    expect(folders.toInstall(['XAAA'])).toHaveLength(1);
  });

  it('sees packs added and removed when it reads again', async () => {
    pack('A', 'XAAA');
    pack('B', 'XBBB');
    const folders = service();
    await folders.add(folder);
    await folders.settled();
    rmSync(path.join(folder, 'A.zip'));
    pack('C', 'XCCC');
    await folders.scan(folder);
    await folders.settled();
    const { airports } = (await folders.status()).folders[0] ?? { airports: [] };
    expect(airports.map((airport) => airport.ident)).toEqual(['XBBB', 'XCCC']);
  });

  it('keeps what it read while the drive is away', async () => {
    pack('A', 'XAAA');
    const folders = service();
    await folders.add(folder);
    await folders.settled();
    renameSync(folder, `${folder} away`);
    await folders.scan();
    await folders.settled();
    expect((await folders.status()).folders[0]).toMatchObject({
      state: SceneryFolderState.missing,
      airports: [{ ident: 'XAAA' }],
    });
  });

  it('refuses a missing folder and one inside a chosen one', async () => {
    const folders = service();
    await expect(folders.add(path.join(root, 'none'))).rejects.toMatchObject({
      code: SceneryFolderErrorCode.notAFolder,
    });
    await folders.add(folder);
    const inside = path.join(folder, 'USA');
    mkdirSync(inside);
    for (const other of [folder, inside, root]) {
      await expect(folders.add(other)).rejects.toMatchObject({
        code: SceneryFolderErrorCode.alreadyChosen,
      });
    }
    await folders.settled();
  });

  it('forgets a folder with its airports; its files stay', async () => {
    pack('A', 'XAAA');
    const folders = service();
    await folders.add(folder);
    await folders.settled();
    expect((await folders.remove(folder)).folders).toEqual([]);
    expect(database.airport('XAAA')).toBeUndefined();
    await expect(folders.remove(folder)).rejects.toMatchObject({
      code: SceneryFolderErrorCode.unknownFolder,
    });
    // Still there: choosing it again finds the same.
    await folders.add(folder);
    await folders.settled();
    expect(database.airport('XAAA')).toBeDefined();
  });

  it('at the start reads what was never read and forgets what is no longer chosen', async () => {
    pack('A', 'XAAA');
    database.replaceSceneryFolder('D:/Old', '1', [], []);
    chosen = [folder];
    const folders = service();
    await folders.start();
    await folders.settled();
    expect(database.sceneryFolderPaths()).toEqual([folder]);
  });
});
