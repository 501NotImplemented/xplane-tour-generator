// Real folders and ZIP files in a temporary folder.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { SceneryFileProblem } from '@xtour/core';
import { findSceneryContainers, packAptDats, readSceneryContainer } from '../scenery-folder';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'xtour-scenery-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const put = (name: string, content: Uint8Array | string = ''): void => {
  const file = path.join(root, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};
const zip = (files: Record<string, string>): Uint8Array =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));

async function scan() {
  const containers = await findSceneryContainers(root);
  return Promise.all(
    containers.map(async (container) => ({
      file: path.relative(root, container.path).replaceAll('\\', '/'),
      ...(await readSceneryContainer(container, [])),
    })),
  );
}

describe('a folder of downloaded scenery', () => {
  it('finds packs in archives and in folders, at any depth', async () => {
    put('West/KSMO.zip', zip({ 'KSMO Santa Monica/Earth nav data/apt.dat': 'one' }));
    put('KBUR Burbank/earth nav data/APT.DAT', 'two');
    put('readme.txt', 'not a pack');
    const found = await scan();
    expect(found.map(({ file, packs }) => [file, packs[0]?.packName, packs[0]?.text])).toEqual([
      ['KBUR Burbank', 'KBUR Burbank', 'two'],
      ['West/KSMO.zip', 'KSMO Santa Monica', 'one'],
    ]);
  });

  it('counts a second copy inside a pack once', async () => {
    put('KBUR/Earth nav data/apt.dat', 'outer');
    put('KBUR/KBUR/Earth nav data/apt.dat', 'inner');
    expect(await scan()).toHaveLength(1);
    expect(
      packAptDats([
        'A/A/Earth nav data/apt.dat',
        'A/Earth nav data/apt.dat',
        '__MACOSX/A/Earth nav data/apt.dat',
      ]),
    ).toEqual(['A/Earth nav data/apt.dat']);
  });

  it('names a pack at the root of an archive by the archive', async () => {
    put('KAVX Catalina.zip', zip({ 'Earth nav data/apt.dat': 'x' }));
    expect((await scan())[0]?.packs[0]?.packName).toBe('KAVX Catalina');
  });

  it('reports what cannot be read and goes on with the rest', async () => {
    put('bad.zip', 'not a zip, only text that is long enough to look at');
    put('good.zip', zip({ 'Good/Earth nav data/apt.dat': 'x' }));
    put('late.part2.rar', 'x');
    put('nested.zip', zip({ 'inner.zip': 'x' }));
    put('setup.exe', 'x');
    put('trees.zip', zip({ 'Trees/library.txt': 'x' }));
    const found = new Map((await scan()).map(({ file, problem }) => [file, problem]));
    expect(Object.fromEntries(found)).toEqual({
      'bad.zip': SceneryFileProblem.broken,
      'good.zip': null,
      'late.part2.rar': SceneryFileProblem.missingVolume,
      'nested.zip': SceneryFileProblem.nested,
      'setup.exe': SceneryFileProblem.unsupported,
      'trees.zip': null,
    });
  });

  it('takes an archive in parts once, by its first part', async () => {
    put('KMSP.part1.rar', 'x');
    put('KMSP.part2.rar', 'x');
    expect((await scan()).map(({ file, problem }) => [file, problem])).toEqual([
      ['KMSP.part1.rar', SceneryFileProblem.noTool],
    ]);
  });
});
