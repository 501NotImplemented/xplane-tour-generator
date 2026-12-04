/**
 * Saved tours (M4): one JSON file per save in the application's `tours`
 * folder, in a small draft format until M5 brings the canonical tour schema
 * and the library. A save never overwrites (plan, section 23.1: "write tools
 * create new tour versions and never overwrite silently"): the file name
 * carries the time of the save, and a clash gets a number.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Application, type GeneratorRequest, type RouteCandidate } from '@xtour/core';
import { TourDraftFormat } from './api.constants';
import type { Provenance } from './provenance';

export interface TourDraft {
  readonly format: typeof TourDraftFormat.name;
  readonly version: typeof TourDraftFormat.version;
  readonly name: string;
  readonly savedAt: string;
  readonly application: string;
  /** The request that makes the same candidate again. */
  readonly request: GeneratorRequest;
  /** 1 is the first candidate of that request. */
  readonly rank: number;
  readonly candidate: RouteCandidate;
  readonly provenance: Provenance;
}

/** At most this many saves with the same name in the same second. */
const MaxClashes = 100;
/** The first save keeps the plain name; the second gets "-2". */
const FirstSave = 1;
const JsonIndent = 2;
const FileExistsCode = 'EEXIST';
/** "2026-12-04T21:12:22.123Z" → "20261204-211222" */
const stamp = (iso: string): string =>
  iso
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .replace(/\.\d+Z$/, '');

/** A file-name-safe form of the tour name: letters (any script), digits, dashes. */
export function fileSlug(name: string): string {
  const slug = name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'tour' : slug;
}

export class TourStore {
  constructor(private readonly directory: string) {}

  /** Writes the draft to a new file and returns its path. */
  async save(draft: TourDraft): Promise<string> {
    await mkdir(this.directory, { recursive: true });
    const base = `${fileSlug(draft.name)}-${stamp(draft.savedAt)}`;
    const json = `${JSON.stringify(draft, null, JsonIndent)}\n`;
    for (let clash = FirstSave; clash <= MaxClashes; clash += 1) {
      const name = clash === FirstSave ? base : `${base}-${clash}`;
      const file = path.join(this.directory, `${name}${TourDraftFormat.extension}`);
      try {
        await writeFile(file, json, { encoding: 'utf8', flag: 'wx' });
        return file;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== FileExistsCode) throw error;
      }
    }
    throw new Error(`could not find a free file name for ${base}`);
  }
}

export const TourDraftApplication = `${Application.displayName} ${Application.version}`;
