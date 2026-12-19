import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import i18next from 'i18next';
import type { Tour } from '@xtour/core';
import {
  addOnMapEdit,
  removeOnMapEdit,
  bookletFileName,
  changedDetails,
  fromDateTimeLocal,
  syncedDetails,
  tourDetails,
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
    expect(statusText('in-progress', uk)).toBe('триває');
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

describe('map editing', () => {
  // Made-up airfields on a line of latitude.
  const stop = (ident: string, longitude: number) => ({ ident, latitude: 50, longitude });
  const loop = {
    type: 'radial-loop',
    stops: [stop('BASE', 0), stop('ZZAA', 2), stop('ZZBB', 4), stop('BASE', 0)],
  } as unknown as Tour;
  const line = {
    type: 'point-to-point',
    stops: [stop('ZZAA', 0), stop('ZZBB', 2), stop('ZZAA', 4)],
  } as unknown as Tour;

  it('adds an airport where it lengthens the route least', () => {
    expect(addOnMapEdit(loop, stop('NEW', 3))).toEqual({ kind: 'add', index: 2, ident: 'NEW' });
    expect(addOnMapEdit(line, stop('NEW', 5))).toEqual({ kind: 'add', index: 3, ident: 'NEW' });
  });

  it("removes a stop's last visit, never a loop's base or an airport off the route", () => {
    expect(removeOnMapEdit(loop, 'ZZBB')).toEqual({ kind: 'remove', index: 2 });
    expect(removeOnMapEdit(loop, 'BASE')).toBeUndefined();
    expect(removeOnMapEdit(loop, 'NONE')).toBeUndefined();
    expect(removeOnMapEdit(line, 'ZZAA')).toEqual({ kind: 'remove', index: 2 });
  });
});

describe('the tour details form', () => {
  const tour = {
    name: 'Alpine loop',
    description: 'Lakes and passes.',
    author: { name: null },
    tags: ['alps', 'vfr'],
    // Generated tours keep seconds; the form keeps minutes.
    plannedAt: '2026-12-13T14:29:25.123Z',
  } as unknown as Tour;

  it('sends nothing for a tour just opened, though the form drops the seconds', () => {
    const details = tourDetails(tour);
    expect(details.plannedAt).toBe('2026-12-13T14:29');
    expect(changedDetails(details, details)).toBeUndefined();
    // Spaces around the name and a tag spelling are no change either.
    expect(changedDetails({ ...details, name: ' Alpine loop ', tags: 'alps,vfr' }, details)).toBe(
      undefined,
    );
  });

  it('sends only the fields the pilot changed', () => {
    const base = tourDetails(tour);
    expect(changedDetails({ ...base, name: 'Alpine grand loop ' }, base)).toEqual({
      name: 'Alpine grand loop',
    });
    expect(
      changedDetails({ ...base, plannedAt: '2026-12-14T08:00', authorName: ' ' }, base),
    ).toEqual({ plannedAt: '2026-12-14T08:00:00.000Z' });
    expect(changedDetails({ ...base, authorName: 'Ann' }, base)).toEqual({ authorName: 'Ann' });
  });

  it('takes the new values of fields the pilot has not touched when the tour changes elsewhere', () => {
    const base = tourDetails(tour);
    const typed = { ...base, description: 'Lakes, passes and a glacier.' };
    const next = tourDetails({
      ...tour,
      name: 'Alpine loop (2027 texts)',
      description: 'New text.',
    });
    // The name follows the tour; the description the pilot is writing stays theirs.
    expect(syncedDetails(typed, base, next)).toEqual({
      ...next,
      description: 'Lakes, passes and a glacier.',
    });
    expect(changedDetails(syncedDetails(typed, base, next), next)).toEqual({
      description: 'Lakes, passes and a glacier.',
    });
  });
});
