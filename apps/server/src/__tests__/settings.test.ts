import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
});
