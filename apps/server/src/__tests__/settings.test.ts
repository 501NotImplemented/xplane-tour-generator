import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SharedCatalogUrl } from '@xtour/core';
import { SettingsStore } from '../settings';

let temporary: string;
beforeEach(async () => {
  temporary = await mkdtemp(path.join(os.tmpdir(), 'xtour-settings-'));
});
afterEach(async () => {
  await rm(temporary, { recursive: true, force: true });
});

describe('SettingsStore', () => {
  it('creates the file with defaults on first start', async () => {
    const result = await new SettingsStore(temporary).load();
    expect(result.kind).toBe('created');
    expect(result.settings.ui.language).toBe('en');
    expect(JSON.parse(await readFile(path.join(temporary, 'settings.json'), 'utf8'))).toEqual(
      result.settings,
    );
  });

  it('fills missing fields with defaults', async () => {
    await writeFile(path.join(temporary, 'settings.json'), '{"ui":{"language":"uk"}}');
    const result = await new SettingsStore(temporary).load();
    expect(result.kind).toBe('loaded');
    expect(result.settings.ui).toEqual({
      language: 'uk',
      openWindowOnStart: true,
      sightDensity: 'normal',
    });
    expect(result.settings.catalogs.urls).toEqual([SharedCatalogUrl]);
  });

  it('keeps a catalog list the user emptied', async () => {
    await writeFile(path.join(temporary, 'settings.json'), '{"catalogs":{"urls":[]}}');
    const result = await new SettingsStore(temporary).load();
    expect(result.settings.catalogs.urls).toEqual([]);
  });

  it('keeps an invalid file untouched and starts with defaults', async () => {
    const file = path.join(temporary, 'settings.json');
    await writeFile(file, '{"server":{"port":"high"}}');
    const result = await new SettingsStore(temporary).load();
    expect(result.kind).toBe('invalid');
    expect(await readFile(file, 'utf8')).toBe('{"server":{"port":"high"}}');
  });

  it('copies a file it cannot read before the defaults are saved over it', async () => {
    const file = path.join(temporary, 'settings.json');
    // Cut short by a crash mid-write.
    await writeFile(file, '{"xplane":{"installationPath":"D:\\\\X-Plane 12"');
    const store = new SettingsStore(temporary);
    const result = await store.load(new Date('2026-12-13T14:29:25.123Z'));
    if (result.kind !== 'invalid') throw new Error(`expected invalid, got ${result.kind}`);
    expect(path.basename(result.backup)).toBe('settings.json.bad-20261213-142925');
    await store.save(result.settings);
    expect(await readFile(result.backup, 'utf8')).toContain('X-Plane 12');
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(result.settings);
    // The save left no temporary file behind.
    expect((await readdir(temporary)).sort()).toEqual([
      'settings.json',
      'settings.json.bad-20261213-142925',
    ]);
  });
});
