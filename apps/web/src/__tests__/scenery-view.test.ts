import { describe, expect, it } from 'vitest';
import type { AirportDetail } from '@xtour/core';
import {
  EmptySceneryDraft,
  hasCustomScenery,
  sceneryDrafts,
  sceneryFromDrafts,
} from '../scenery-view';

const item = {
  name: 'Field',
  url: 'https://example.org/field',
  ident: 'ZZ1',
  payware: true,
  required: false,
};

describe('tour scenery', () => {
  it('turns the rows into the list the tour keeps and back', () => {
    const drafts = sceneryDrafts([item, { ...item, ident: null }]);
    expect(drafts.map((draft) => draft.ident)).toEqual(['ZZ1', '']);
    expect(
      sceneryFromDrafts([
        ...drafts,
        { ...EmptySceneryDraft, name: ' Mesh ', url: ' http://example.org/m ', ident: ' zz2 ' },
        EmptySceneryDraft,
      ]),
    ).toEqual([
      item,
      { ...item, ident: null },
      { name: 'Mesh', url: 'http://example.org/m', ident: 'ZZ2', payware: false, required: false },
    ]);
    expect(sceneryDrafts(undefined)).toEqual([]);
  });

  it('refuses a row without a name or an http(s) link', () => {
    expect(
      sceneryFromDrafts([{ ...EmptySceneryDraft, url: 'https://example.org' }]),
    ).toBeUndefined();
    expect(
      sceneryFromDrafts([{ ...EmptySceneryDraft, name: 'X', url: 'javascript:alert(1)' }]),
    ).toBeUndefined();
    expect(sceneryFromDrafts([{ ...EmptySceneryDraft, name: 'X', ident: 'ZZ1' }])).toBeUndefined();
  });

  it('tells an airport in a custom scenery pack from one only in the global data', () => {
    const airport = (kinds: string[]) =>
      ({
        sceneryPacks: kinds.map((kind) => ({ packName: kind, kind })),
      }) as unknown as AirportDetail;
    expect(hasCustomScenery(airport(['custom', 'global']))).toBe(true);
    expect(hasCustomScenery(airport(['global']))).toBe(false);
    expect(hasCustomScenery(undefined)).toBe(false);
  });
});
