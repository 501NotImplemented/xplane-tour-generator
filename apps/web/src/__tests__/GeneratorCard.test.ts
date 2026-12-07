import { describe, expect, it } from 'vitest';
import type { RouteCandidate } from '@xtour/core';
import { shownCandidate } from '../GeneratorCard';

describe('generator card', () => {
  it('outlines the countries a candidate was kept to', () => {
    const candidate = { airports: [], legs: [] } as unknown as RouteCandidate;
    expect(shownCandidate(candidate, { countries: ['UA', 'PL'] })?.areas).toEqual(['UA', 'PL']);
    expect(shownCandidate(candidate, {})?.areas).toEqual([]);
    expect(shownCandidate(undefined, { countries: ['UA'] })).toBeUndefined();
  });
});
