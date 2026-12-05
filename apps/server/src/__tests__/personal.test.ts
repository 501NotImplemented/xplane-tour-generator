import { describe, expect, it } from 'vitest';
import { personalFeatures } from '../personal';

describe('personalFeatures', () => {
  it('is on only with XTOUR_PERSONAL=1', () => {
    expect(personalFeatures({ XTOUR_PERSONAL: '1' })).toBe(true);
    expect(personalFeatures({ XTOUR_PERSONAL: 'yes' })).toBe(false);
    expect(personalFeatures({})).toBe(false);
  });
});
