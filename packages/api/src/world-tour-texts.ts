/**
 * Keeping the texts of the World VFR tours in the library up to date. When a
 * new version of the app ships better texts (a title, a story, a leg's
 * briefing), a tour the pilot has not edited gets them; one the pilot
 * changed keeps the pilot's words.
 *
 * "Not edited" is told by a fingerprint of the tour's texts, kept in the
 * marker file when the app writes them. Tours added by 0.9.6–0.9.7 have none:
 * for them the title and summary they shipped with stand in (the texts of
 * that version, data/world-tours/previous/).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Tour } from '@xtour/core';

const MarkerIndentation = 2;

/** What the app wrote into one World VFR tour of the library. */
export interface WorldTourRecord {
  /** The library's id of the tour. */
  readonly tourId: string;
  /** The fingerprint of its texts as the app wrote them; empty: the pilot's own. */
  readonly texts: string;
  /** The fingerprint of the shipped texts written (shippedFingerprint). */
  readonly shipped: string;
}

/** The marker file: the tours added, and what was written into them. */
export interface WorldMarker {
  readonly added: Set<string>;
  readonly tours: Map<string, WorldTourRecord>;
}

export async function readWorldMarker(file: string): Promise<WorldMarker> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as {
      added?: unknown;
      tours?: Record<string, Partial<WorldTourRecord>>;
    };
    const added = new Set(
      Array.isArray(raw.added) ? raw.added.filter((id) => typeof id === 'string') : [],
    );
    const tours = new Map<string, WorldTourRecord>();
    for (const [id, record] of Object.entries(raw.tours ?? {})) {
      if (
        typeof record.tourId === 'string' &&
        typeof record.texts === 'string' &&
        typeof record.shipped === 'string'
      ) {
        tours.set(id, { tourId: record.tourId, texts: record.texts, shipped: record.shipped });
      }
    }
    return { added, tours };
  } catch {
    return { added: new Set(), tours: new Map() };
  }
}

export async function writeWorldMarker(file: string, marker: WorldMarker): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  const json = {
    added: [...marker.added].sort(),
    tours: Object.fromEntries([...marker.tours].sort(([a], [b]) => a.localeCompare(b))),
  };
  await writeFile(temporary, `${JSON.stringify(json, null, MarkerIndentation)}\n`, 'utf8');
  await rename(temporary, file);
}

/** A fingerprint of everything a tour says in words: changed by any edit of them. */
export function textFingerprint(tour: Tour): string {
  const words = {
    name: tour.name,
    description: tour.description,
    briefings: tour.briefings ?? null,
    legs: tour.legs.map((leg) => ({
      booklet: leg.booklet,
      points: leg.waypoints.map((point) => point.name),
    })),
  };
  return createHash('sha256').update(JSON.stringify(words)).digest('hex');
}

/** The title and summary a tour shipped with in an earlier version, any language. */
export interface PreviousTexts {
  readonly titles: readonly string[];
  readonly summaries: readonly string[];
  /** Its airports in order, space-separated, as it shipped then: to find it in the library. */
  readonly routes?: readonly string[];
}

/** Reads the texts of earlier versions (previous/*.json): the tour's id to its texts. */
export async function readPreviousTexts(file: string): Promise<Map<string, PreviousTexts>> {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, PreviousTexts>;
    return new Map(Object.entries(raw));
  } catch {
    return new Map();
  }
}

/** Whether a tour added before fingerprints were kept still has the texts it shipped with. */
export const shippedUnchanged = (tour: Tour, previous: PreviousTexts | undefined): boolean =>
  previous !== undefined &&
  previous.titles.includes(tour.name) &&
  previous.summaries.includes(tour.description);
