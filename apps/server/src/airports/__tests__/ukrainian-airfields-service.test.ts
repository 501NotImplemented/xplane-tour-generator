import { describe, expect, it, vi } from 'vitest';
import type { UkrainianAirfield } from '@xtour/core';
import { UkrainianAirfieldsService } from '../ukrainian-airfields-service';

const Alupka: UkrainianAirfield = {
  ident: 'UKFL',
  name: 'Alupka',
  region: 'AR Crimea',
  pack: 'Alupka',
  installed: true,
};

function service(start: string | null, found: UkrainianAirfield[] = [Alupka]) {
  let repository = start;
  let now = 0;
  const read = vi.fn(async () => found);
  const target = new UkrainianAirfieldsService({
    repository: () => repository,
    saveRepository: async (folder) => {
      repository = folder;
    },
    xplaneRoot: () => 'X',
    now: () => now,
    read,
  });
  return { target, read, tick: (ms: number) => (now += ms), repository: () => repository };
}

describe('UkrainianAirfieldsService', () => {
  it('reads nothing while no folder is set', async () => {
    const { target, read } = service(null);
    expect(await target.get()).toEqual({ repository: null, airfields: [], problem: null });
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps the airfields for a minute', async () => {
    const { target, read, tick } = service('D:/Repo');
    expect((await target.get()).airfields).toEqual([Alupka]);
    await target.get();
    expect(read).toHaveBeenCalledTimes(1);
    tick(61_000);
    await target.get();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('saves a new folder, trimmed, and says when it holds no packs', async () => {
    const { target, repository } = service(null, []);
    expect(await target.setRepository('  D:/Empty  ')).toEqual({
      repository: 'D:/Empty',
      airfields: [],
      problem: 'not-found',
    });
    expect(repository()).toBe('D:/Empty');
    expect((await target.setRepository('')).repository).toBeNull();
  });
});
