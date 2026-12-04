import { describe, expect, it } from 'vitest';
import { Theme, loadTheme, resolveTheme } from '../theme';

describe('theme', () => {
  it('follows the system for "As in Windows" and keeps a chosen theme', () => {
    expect(resolveTheme(Theme.system, true)).toBe(Theme.night);
    expect(resolveTheme(Theme.system, false)).toBe(Theme.day);
    expect(resolveTheme(Theme.day, true)).toBe(Theme.day);
    expect(resolveTheme(Theme.night, false)).toBe(Theme.night);
  });

  it('starts as in Windows when nothing valid is stored', () => {
    // Tests run without a browser: there is no storage at all.
    expect(loadTheme()).toBe(Theme.system);
  });
});
