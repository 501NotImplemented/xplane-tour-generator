import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileSlug, TourStore, type TourDraft } from '../tour-store';

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

const draft = (name: string): TourDraft =>
  ({ name, savedAt: '2026-12-04T21:12:22.123Z' }) as unknown as TourDraft;

describe('tour store', () => {
  it('makes file names from any script', () => {
    expect(fileSlug('Alaska in January')).toBe('alaska-in-january');
    expect(fileSlug('Коло від Києва!')).toBe('коло-від-києва');
    expect(fileSlug('***')).toBe('tour');
  });

  it('never overwrites: a second save with the same name and time gets a number', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-tours-'));
    const store = new TourStore(path.join(directory, 'tours'));
    const first = await store.save(draft('Germany'));
    const second = await store.save(draft('Germany'));
    expect(path.basename(first)).toBe('germany-20261204-211222.json');
    expect(path.basename(second)).toBe('germany-20261204-211222-2.json');
    expect(await readdir(path.join(directory, 'tours'))).toHaveLength(2);
    expect(JSON.parse(await readFile(first, 'utf8'))).toMatchObject({ name: 'Germany' });
  });
});
