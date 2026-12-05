import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TestPresetId, TestPresets } from '@xtour/core';
import type { SaveTourInput } from '../api-inputs';
import { TestTourTag, addTestTours } from '../test-tours';
import type { TourApi } from '../tour-api';

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function markerFile(): string {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'xtour-test-tours-'));
  folders.push(folder);
  return path.join(folder, 'test-tours.json');
}

/** Generates one candidate for every preset but those in `missing`. */
function fakeApi(missing: readonly string[] = []) {
  const saved: SaveTourInput[] = [];
  const api = {
    generateCandidates: (request: { seed?: string }) => ({
      // As the generator answers: the seed a number, the time filled in.
      request: {
        ...TestPresets.find((preset) => preset.id === request.seed)?.request,
        seed: 1,
        plannedAt: '2027-01-15T18:30:00.000Z',
      },
      candidates: missing.includes(request.seed ?? '') ? [] : [{}],
    }),
    saveTour: async (input: SaveTourInput) => {
      saved.push(input);
      return { tour: {} };
    },
  } as unknown as TourApi;
  return { api, saved };
}

const text = (id: string) => ({ name: `Name ${id}`, description: `About ${id}` });

describe('addTestTours', () => {
  it('saves every preset once, named, described and tagged', async () => {
    const file = markerFile();
    const { api, saved } = fakeApi();
    const added = await addTestTours(api, text, file);
    expect(added).toEqual(TestPresets.map((preset) => preset.id));
    expect(saved.map((input) => [input.name, input.description, input.tags, input.rank])).toEqual(
      TestPresets.map((preset) => [`Name ${preset.id}`, `About ${preset.id}`, [TestTourTag], 1]),
    );
    expect(await addTestTours(api, text, file)).toEqual([]);
    expect(saved).toHaveLength(TestPresets.length);
  });

  it('does not bring back a deleted test tour', async () => {
    const file = markerFile();
    writeFileSync(file, JSON.stringify({ added: [TestPresetId.alaska] }));
    const { api, saved } = fakeApi();
    expect(await addTestTours(api, text, file)).toEqual([
      TestPresetId.ukraine,
      TestPresetId.germany,
    ]);
    expect(saved.map((input) => input.name)).not.toContain(`Name ${TestPresetId.alaska}`);
  });

  it('tries a preset again later when it gives no candidates', async () => {
    const file = markerFile();
    const first = fakeApi([TestPresetId.ukraine]);
    expect(await addTestTours(first.api, text, file)).not.toContain(TestPresetId.ukraine);
    expect(JSON.parse(readFileSync(file, 'utf8')).added).not.toContain(TestPresetId.ukraine);
    const second = fakeApi();
    expect(await addTestTours(second.api, text, file)).toEqual([TestPresetId.ukraine]);
  });

  it('starts afresh from a broken marker file', async () => {
    const file = markerFile();
    writeFileSync(file, 'not json');
    expect(await addTestTours(fakeApi().api, text, file)).toHaveLength(TestPresets.length);
  });
});
