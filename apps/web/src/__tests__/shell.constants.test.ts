import { describe, expect, it } from 'vitest';
import { Section, SectionLabels, loadSection } from '../shell.constants';

describe('sections', () => {
  it('names every section and opens Plan first', () => {
    expect(Object.keys(SectionLabels).sort()).toEqual(Object.values(Section).sort());
    expect(loadSection()).toBe(Section.plan);
  });
});
