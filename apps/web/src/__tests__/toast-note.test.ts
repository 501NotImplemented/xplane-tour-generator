import { describe, expect, it } from 'vitest';
import { noteLifetime } from '../toast-note';
import { ToastHideMs } from '../toast.constants';

describe('noteLifetime', () => {
  it('lets a result go away by itself', () => {
    expect(noteLifetime({ text: 'Exported' })).toBe(ToastHideMs);
  });

  it('keeps an error until it is closed', () => {
    expect(noteLifetime({ text: 'Failed', error: true })).toBeUndefined();
  });

  it('keeps a note with a list to read', () => {
    expect(noteLifetime({ text: 'Checked', details: ['UKBB missing'] })).toBeUndefined();
  });
});
