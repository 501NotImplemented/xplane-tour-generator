import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { LocaleIssueKind } from '@xtour/core';
import { LocaleStore } from '../locale-store';

const logger = pino({ level: 'silent' });
const builtInLocales = fileURLToPath(new URL('../../../../../locales/', import.meta.url));

let userLocales: string;
beforeEach(async () => {
  userLocales = await mkdtemp(path.join(os.tmpdir(), 'xtour-locales-'));
});
afterEach(async () => {
  await rm(userLocales, { recursive: true, force: true });
});

describe('LocaleStore', () => {
  it('merges user overrides and adds user locales, reporting broken files', async () => {
    await mkdir(path.join(userLocales, 'uk'), { recursive: true });
    await writeFile(
      path.join(userLocales, 'uk', 'common.json'),
      JSON.stringify({ tray: { quit: 'Закрити' } }),
    );
    await mkdir(path.join(userLocales, 'nl'), { recursive: true });
    await writeFile(path.join(userLocales, 'nl', 'common.json'), '{ not json');

    const store = new LocaleStore({ builtIn: builtInLocales, user: userLocales }, logger);
    await store.reload();

    expect(store.translate('uk', 'common', 'tray.quit')).toBe('Закрити');
    expect(store.translate('uk', 'common', 'tray.open')).toBe('Відкрити');
    expect(store.translate('nl', 'common', 'tray.open')).toBe('Open');
    expect(store.report()).toContainEqual(
      expect.objectContaining({ locale: 'nl', kind: LocaleIssueKind.invalidJson }),
    );
    const summaries = store.summaries();
    expect(summaries.find((summary) => summary.locale === 'uk')).toMatchObject({
      builtIn: true,
      userOverrides: true,
      coverage: 1,
    });
    expect(summaries.find((summary) => summary.locale === 'nl')?.coverage).toBe(0);
  });

  it('serves nested resources for i18next', async () => {
    const store = new LocaleStore({ builtIn: builtInLocales, user: userLocales }, logger);
    await store.reload();
    expect(store.resources('uk', 'common')).toMatchObject({ tray: { open: 'Відкрити' } });
    expect(store.resources('xx', 'common')).toBeUndefined();
  });
});
