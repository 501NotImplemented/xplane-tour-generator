import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import i18next from 'i18next';
import type { Tour } from '@xtour/core';
import {
  bookletFileName,
  fromDateTimeLocal,
  importText,
  importWarningText,
  parseTags,
  statusText,
  toDateTimeLocal,
  topologyOf,
  tourIdents,
  xplaneCheckMessage,
} from '../tour-view';

async function translator(locale: string) {
  const resources = JSON.parse(
    await readFile(
      path.join(import.meta.dirname, `../../../../locales/${locale}/common.json`),
      'utf8',
    ),
  ) as Record<string, unknown>;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: locale,
    resources: { [locale]: { common: resources } },
    defaultNS: 'common',
    interpolation: { escapeValue: false },
  });
  return i18n.t;
}

describe('tour view', () => {
  it('reads tags from a comma-separated text, once each', () => {
    expect(parseTags(' grid, An-2 ,, grid ,VFR')).toEqual(['grid', 'An-2', 'VFR']);
    expect(parseTags('')).toEqual([]);
  });

  it('turns datetime-local values (UTC) into ISO times and back', () => {
    expect(toDateTimeLocal('2027-06-15T06:00:00.000Z')).toBe('2027-06-15T06:00');
    expect(fromDateTimeLocal('2027-06-15T06:00')).toBe('2027-06-15T06:00:00.000Z');
    expect(fromDateTimeLocal('')).toBeUndefined();
  });

  it('draws a radial loop as a loop', () => {
    expect(topologyOf({ type: 'radial-loop' })).toBe('radial-loop');
    expect(topologyOf({ type: 'free' })).toBe('point-to-point');
  });

  it('explains imports and their warnings in both languages', async () => {
    const en = await translator('en');
    const uk = await translator('uk');
    const tour = { name: 'Shared' } as Tour;
    expect(importText({ tour, action: 'copied', warnings: [] }, en)).toContain('as a copy');
    expect(importWarningText({ code: 'airport-moved', ident: 'EDFE', nm: -2.4 }, en)).toBe(
      'EDFE is 2 NM from where the package puts it',
    );
    expect(importWarningText({ code: 'unresolved-airport', ident: 'GONE' }, uk)).toBe(
      'GONE немає в базі аеродромів',
    );
    expect(statusText('in-progress', uk)).toBe('у процесі');
  });

  it('asks X-Plane about each airport once, and explains the answer', async () => {
    const en = await translator('en');
    const uk = await translator('uk');
    const stops = [
      { ident: 'UKKK' },
      { ident: 'UA 0012' },
      { ident: 'ukkk' },
    ] as unknown as Tour['stops'];
    expect(tourIdents({ stops })).toEqual(['UKKK', 'UA0012']);
    expect(xplaneCheckMessage({ found: ['UKKK', 'UKBB', 'UKKJ'], missing: [] }, uk).text).toBe(
      'X-Plane знає всі 3 аеродроми цього туру.',
    );
    expect(xplaneCheckMessage({ found: ['UKKK'], missing: ['UA0012', 'ZZZZ'] }, en)).toEqual({
      text: "Not in X-Plane's navigation data: UA0012, ZZZZ",
      error: true,
    });
  });

  it('names the booklet file after the tour, safely', () => {
    expect(bookletFileName('Довкола Франкфурта, без EDDF')).toBe(
      'Довкола Франкфурта, без EDDF.pdf',
    );
    expect(bookletFileName('A/B: "test"?')).toBe('A B test.pdf');
    expect(bookletFileName('Loop.  ')).toBe('Loop.pdf');
    expect(bookletFileName('???')).toBe('booklet.pdf');
  });
});
