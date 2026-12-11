import { describe, expect, it } from 'vitest';
import { BadgeCatalog } from '@xtour/core';
import { BadgeIcons } from '../badge-icons';

describe('badge icons', () => {
  it('gives every badge of the catalog its own icon', () => {
    const missing = BadgeCatalog.map((badge) => badge.id).filter((id) => !(id in BadgeIcons));
    expect(missing).toEqual([]);
    expect(Object.keys(BadgeIcons).filter((id) => !BadgeCatalog.some((b) => b.id === id))).toEqual(
      [],
    );
  });
});
