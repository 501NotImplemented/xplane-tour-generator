import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BadgeCatalog, mayCount } from '../badge-catalog';

describe('BadgeCatalog', () => {
  it('has unique ids and at most six rising levels', () => {
    const ids = BadgeCatalog.map((badge) => badge.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const badge of BadgeCatalog) {
      expect(badge.ladder.length).toBeGreaterThan(0);
      expect(badge.ladder.length).toBeLessThanOrEqual(6);
      expect([...badge.ladder].sort((a, b) => a - b)).toEqual(badge.ladder);
    }
  });

  it('keeps logbook lines from the badges that need a track', () => {
    const trackOnly = BadgeCatalog.find((badge) => badge.trackOnly);
    const any = BadgeCatalog.find((badge) => !badge.trackOnly);
    const line = { kind: 'flight', facts: { evidence: 'logbook' } } as never;
    expect(trackOnly && mayCount(trackOnly, line)).toBe(false);
    expect(any && mayCount(any, line)).toBe(true);
    expect(trackOnly && mayCount(trackOnly, { kind: 'award', at: '2026-01-01T00:00:00Z' })).toBe(
      true,
    );
  });

  it('has a name and a text in every language', () => {
    for (const locale of ['en', 'uk']) {
      const texts = JSON.parse(
        readFileSync(
          new URL(`../../../../../locales/${locale}/common.json`, import.meta.url),
          'utf8',
        ),
      ) as { badges: Record<string, { name?: string; text?: string }> };
      for (const badge of BadgeCatalog) {
        expect(texts.badges[badge.id]?.name, `${locale} ${badge.id}`).toBeTruthy();
        expect(texts.badges[badge.id]?.text, `${locale} ${badge.id}`).toBeTruthy();
      }
      expect(Object.keys(texts.badges).sort()).toEqual(
        BadgeCatalog.map((badge) => badge.id).sort(),
      );
    }
  });
});
