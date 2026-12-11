import { describe, expect, it, vi } from 'vitest';
import { latestLookup } from '../latest-lookup';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('latestLookup', () => {
  it('starts once per key, answers when ready, and falls back on failure', async () => {
    const lookup = latestLookup<number[]>([]);
    const start = vi.fn(async () => [1]);
    expect(lookup('a', start)).toBeUndefined();
    await settle();
    expect(lookup('a', start)).toEqual([1]);
    expect(start).toHaveBeenCalledTimes(1);
    lookup('b', async () => Promise.reject(new Error('offline')));
    await settle();
    expect(lookup('b', start)).toEqual([]);
  });
});
