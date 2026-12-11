/**
 * The pilot's tour awards (plan, Phase 13 slice 1): one file,
 * `awards.json` in the data folder, written whole when an award is
 * added. Kept apart from the tours, so an award stays when its tour is
 * changed or deleted.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AircraftClassId, type TourAward } from '@xtour/core';
import { ApiLimit } from './api.constants';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';

export const AwardFile = {
  name: 'awards.json',
  format: 'xtour-awards',
  version: 1,
} as const;
/** Awards kept at most. */
export const MaxAwards = 10_000;
const MaxIdentLength = 16;
const MaxVersionLength = 32;

const Count = z.number().int().min(0);
const StoredAward = z.object({
  tourId: z.uuid(),
  tourVersion: z.string().max(MaxVersionLength),
  tourName: z.string().max(ApiLimit.maxTourNameLength),
  completedAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  aircraftClass: z.enum(AircraftClassId),
  aircraft: z.string().max(ApiLimit.maxTourNameLength).nullable(),
  from: z.string().max(MaxIdentLength),
  to: z.string().max(MaxIdentLength),
  legs: Count,
  distanceNm: z.number().min(0),
  evidence: z.object({ verified: Count, matched: Count, selfReported: Count }),
});

const Stored = z.object({
  format: z.literal(AwardFile.format),
  version: z.number().int().positive(),
  awards: z.array(StoredAward).max(MaxAwards),
});

export class AwardLibrary {
  constructor(private readonly folder: string) {}

  private get file(): string {
    return path.join(this.folder, AwardFile.name);
  }

  /** The kept awards, the newest first; none when the file is missing or unreadable. */
  async list(): Promise<TourAward[]> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    let parsed: ReturnType<typeof Stored.safeParse> | undefined;
    try {
      parsed = Stored.safeParse(JSON.parse(text));
    } catch {
      parsed = undefined;
    }
    if (parsed?.success === true) return parsed.data.awards;
    // Never written over: the file is put aside, and the awards start again.
    await rename(this.file, path.join(this.folder, `awards.unreadable-${Date.now()}.json`));
    return [];
  }

  /** Writes the awards whole (through a temporary file). */
  async save(awards: readonly TourAward[]): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const temporary = `${this.file}.tmp`;
    const body = {
      format: AwardFile.format,
      version: AwardFile.version,
      awards: awards.slice(0, MaxAwards),
    };
    await writeFile(temporary, `${JSON.stringify(body, null, JsonIndent)}\n`, 'utf8');
    await rename(temporary, this.file);
  }
}
