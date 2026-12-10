import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { islandAt } from '@xtour/core';
import { AreaFile, AreaOutlines } from '../area-outlines';

const square = [
  [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
];

describe('area outlines', () => {
  let directory: string;
  beforeAll(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-areas-'));
    const write = (file: string, table: unknown) =>
      writeFile(path.join(directory, file), gzipSync(JSON.stringify(table)));
    await write(AreaFile.countries, { ZZ: { name: 'Testland', polygons: square } });
    await write(AreaFile.regions, { 'ZZ-01': { name: 'North', polygons: square } });
  });
  afterAll(() => rm(directory, { recursive: true, force: true }));

  it('finds a country by its code and a region by its subdivision code', async () => {
    const areas = new AreaOutlines(directory);
    expect(await areas.outline('ZZ')).toEqual({ code: 'ZZ', name: 'Testland', polygons: square });
    expect((await areas.outline('ZZ-01'))?.name).toBe('North');
  });

  it('has nothing for an unknown or malformed code', async () => {
    const areas = new AreaOutlines(directory);
    expect(await areas.outline('ZY')).toBeUndefined();
    expect(await areas.outline('ZZ-99')).toBeUndefined();
    expect(await areas.outline('constructor')).toBeUndefined();
    expect(await areas.outline('../ZZ')).toBeUndefined();
  });

  it('reports a missing file as an error, and reads it once it is there', async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), 'xtour-areas-'));
    const areas = new AreaOutlines(empty);
    await expect(areas.outline('ZZ')).rejects.toThrow();
    await writeFile(
      path.join(empty, AreaFile.countries),
      gzipSync(JSON.stringify({ ZZ: { name: 'Testland', polygons: square } })),
    );
    expect((await areas.outline('ZZ'))?.name).toBe('Testland');
    await rm(empty, { recursive: true, force: true });
  });
});

describe('islands', () => {
  it('reads the shipped islands: St Barths and Madeira are islands, Kyiv is not', async () => {
    const outlines = new AreaOutlines(
      fileURLToPath(new URL('../../../../../data/areas', import.meta.url)),
    );
    const islands = await outlines.islands();
    expect(islands.length).toBeGreaterThan(1000);
    expect(islandAt(islands, 17.9044, -62.8436)).toBeDefined();
    expect(islandAt(islands, 32.6979, -16.7745)).toBeDefined();
    expect(islandAt(islands, 50.345, 30.8947)).toBeUndefined();
  });
});
