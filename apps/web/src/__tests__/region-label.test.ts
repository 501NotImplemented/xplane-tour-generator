import { describe, expect, it } from 'vitest';
import { CommonKey } from '@xtour/core';
import type { TFunction } from 'i18next';
import { byRegionLabel, regionLabel } from '../region-label';

const t = ((key: string) =>
  key === CommonKey.grandRegionUnknown ? 'Region unknown' : key) as TFunction;

describe('regionLabel', () => {
  it('shows the name, the code when the name is unknown, and the unassigned region by words', () => {
    expect(regionLabel({ code: 'ZZ-01', name: 'North Province' }, t)).toBe('North Province');
    expect(regionLabel({ code: 'ZZ-02' }, t)).toBe('ZZ-02');
    expect(regionLabel({ code: 'ZZ-U-A', name: '(unassigned)' }, t)).toBe('Region unknown');
  });
});

describe('byRegionLabel', () => {
  it('orders by label, the unknown region last', () => {
    const regions = [
      { code: 'ZZ-U-A', name: '(unassigned)' },
      { code: 'ZZ-02', name: 'South Province' },
      { code: 'ZZ-01', name: 'North Province' },
    ];
    expect(byRegionLabel(regions, t, 'en').map((region) => region.code)).toEqual([
      'ZZ-01',
      'ZZ-02',
      'ZZ-U-A',
    ]);
  });
});
