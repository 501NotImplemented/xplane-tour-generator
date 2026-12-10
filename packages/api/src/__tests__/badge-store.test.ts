import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BadgeFile, BadgeStore } from '../badge-store';

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe('BadgeStore', () => {
  it('starts with nothing told and keeps what is written', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-badges-'));
    const store = new BadgeStore(directory);
    expect(await store.read()).toEqual({ seen: null, flights: {} });
    await store.write({ seen: ['grass-roots:1'], flights: { f1: null } });
    expect(await store.read()).toEqual({ seen: ['grass-roots:1'], flights: { f1: null } });
  });

  it('puts an unreadable file aside and starts again', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-badges-'));
    await writeFile(path.join(directory, BadgeFile.name), '{ broken', 'utf8');
    const store = new BadgeStore(directory);
    expect(await store.read()).toEqual({ seen: null, flights: {} });
    expect((await readdir(directory)).some((name) => name.startsWith('badges.unreadable-'))).toBe(
      true,
    );
  });

  it('reads the flights again from an older file, keeping what was told', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-badges-'));
    const old = { format: BadgeFile.format, version: 1, seen: ['mriya:1'], flights: { f1: null } };
    await writeFile(path.join(directory, BadgeFile.name), JSON.stringify(old), 'utf8');
    expect(await new BadgeStore(directory).read()).toEqual({ seen: ['mriya:1'], flights: {} });
  });
});
