import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PlanMode,
  Section,
  SectionLabels,
  SettingsView,
  ToursView,
  ViewStorageKey,
  loadSection,
  loadView,
} from '../shell.constants';

/** A localStorage of the test's own. */
function storage(entries: Record<string, string> = {}) {
  const items = new Map(Object.entries(entries));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  });
  return items;
}

describe('sections', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names every section and opens Plan first', () => {
    expect(Object.keys(SectionLabels).sort()).toEqual(Object.values(Section).sort());
    storage();
    expect(loadSection()).toBe(Section.plan);
    expect(loadView(ViewStorageKey.plan, PlanMode)).toBe(PlanMode.tour);
  });

  it('opens a section of an earlier version where it went', () => {
    const items = storage({ [ViewStorageKey.section]: 'catalog' });
    expect(loadSection()).toBe(Section.tours);
    expect(loadView(ViewStorageKey.tours, ToursView)).toBe(ToursView.catalog);
    expect(items.get(ViewStorageKey.section)).toBe(Section.tours);

    storage({ [ViewStorageKey.section]: 'ferry' });
    expect(loadSection()).toBe(Section.plan);
    expect(loadView(ViewStorageKey.plan, PlanMode)).toBe(PlanMode.ferry);

    storage({ [ViewStorageKey.section]: 'aircraft' });
    expect(loadSection()).toBe(Section.settings);
    expect(loadView(ViewStorageKey.settings, SettingsView)).toBe(SettingsView.aircraft);
  });
});
