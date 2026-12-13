import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Tour } from '@xtour/core';
import {
  readPreviousTexts,
  readWorldMarker,
  shippedUnchanged,
  writeWorldMarker,
} from '../world-tour-texts';

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});
const scratch = async () => (directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-texts-')));

describe('readWorldMarker', () => {
  it('reads the marker of 0.9.6–0.9.7, which kept only the ids', async () => {
    const file = path.join(await scratch(), 'marker.json');
    await writeFile(file, JSON.stringify({ added: ['world-vfr-ua'] }), 'utf8');
    const marker = await readWorldMarker(file);
    expect([...marker.added]).toEqual(['world-vfr-ua']);
    expect(marker.tours.size).toBe(0);
  });

  it('writes and reads back the tours with what was written into them', async () => {
    const file = path.join(await scratch(), 'marker.json');
    const record = { tourId: 'abc', texts: 'f1', shipped: 's1' };
    await writeWorldMarker(file, {
      added: new Set(['world-vfr-ua']),
      tours: new Map([['world-vfr-ua', record]]),
    });
    expect((await readWorldMarker(file)).tours.get('world-vfr-ua')).toEqual(record);
  });

  it('starts empty without a file', async () => {
    const marker = await readWorldMarker(path.join(await scratch(), 'none.json'));
    expect(marker.added.size).toBe(0);
  });
});

describe('shippedUnchanged', () => {
  const tour = { name: 'Ukraine', description: 'Fourteen legs.' } as Tour;
  it('holds when the name and description are those shipped', () => {
    expect(shippedUnchanged(tour, { titles: ['Ukraine'], summaries: ['Fourteen legs.'] })).toBe(
      true,
    );
  });
  it('fails when the pilot renamed the tour or nothing was shipped', () => {
    expect(shippedUnchanged(tour, { titles: ['Other'], summaries: ['Fourteen legs.'] })).toBe(
      false,
    );
    expect(shippedUnchanged(tour, undefined)).toBe(false);
  });
});

describe('readPreviousTexts', () => {
  it('reads the shipped texts of the earlier version', async () => {
    const texts = await readPreviousTexts(
      path.join(__dirname, '..', '..', '..', '..', 'data', 'world-tours', 'previous', '0.9.6.json'),
    );
    expect(texts.get('world-vfr-ua')?.titles).toContain('Ukraine: The Logbook of the Blue Wing');
  });
});
