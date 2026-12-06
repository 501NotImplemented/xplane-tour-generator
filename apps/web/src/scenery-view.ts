/**
 * The scenery a tour recommends or requires (TourScenery in the core): the
 * editor's rows and back, and whether the reader has an airport's scenery.
 */
import type { AirportDetail, TourScenery } from '@xtour/core';

/** A row of the editor: the airport as typed, '' for none. */
export interface SceneryDraft {
  readonly name: string;
  readonly url: string;
  readonly ident: string;
  readonly payware: boolean;
  readonly required: boolean;
}

export const EmptySceneryDraft: SceneryDraft = {
  name: '',
  url: '',
  ident: '',
  payware: false,
  required: false,
};

const WebLink = /^https?:\/\/[^\s<>"]+$/i;

export function sceneryDrafts(scenery: readonly TourScenery[] | undefined): SceneryDraft[] {
  return (scenery ?? []).map((item) => ({ ...item, ident: item.ident ?? '' }));
}

/**
 * The rows as the tour keeps them; rows left wholly empty are dropped.
 * Undefined when a row lacks a name or an http(s) link.
 */
export function sceneryFromDrafts(drafts: readonly SceneryDraft[]): TourScenery[] | undefined {
  const rows = drafts
    .map((draft) => ({
      ...draft,
      name: draft.name.trim(),
      url: draft.url.trim(),
      ident: draft.ident.trim(),
    }))
    .filter((draft) => draft.name !== '' || draft.url !== '' || draft.ident !== '');
  if (rows.some((row) => row.name === '' || !WebLink.test(row.url))) return undefined;
  return rows.map((row) => ({
    name: row.name,
    url: row.url,
    ident: row.ident === '' ? null : row.ident.toUpperCase(),
    payware: row.payware,
    required: row.required,
  }));
}

/** The reader has a custom scenery pack with the airport, not only the global one. */
export function hasCustomScenery(airport: AirportDetail | undefined): boolean {
  return airport?.sceneryPacks.some((pack) => pack.kind === 'custom') ?? false;
}
