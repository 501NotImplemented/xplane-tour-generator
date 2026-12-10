import { describe, expect, it } from 'vitest';
import { TimetableSources } from '../timetable-sources';

describe('where to find timetables', () => {
  it('links each source and its first pages over https, each source once', () => {
    const urls = TimetableSources.flatMap((source) => [
      source.url,
      ...source.links.map((link) => link.url),
    ]);
    expect(urls.every((url) => url.startsWith('https://'))).toBe(true);
    expect(new Set(TimetableSources.map((source) => source.id)).size).toBe(TimetableSources.length);
  });
});
