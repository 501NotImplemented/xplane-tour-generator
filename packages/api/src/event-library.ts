/**
 * The pilot's own events (plan, section 3.9, "user-editable"): one file,
 * `events.json` in the data folder, beside the built-in catalog
 * (EventCatalog in core). Written whole on each change.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { CatalogEvent } from '@xtour/core';
import { ApiLimit } from './api.constants';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';

export const EventFile = { name: 'events.json', format: 'xtour-events', version: 1 } as const;
/** The pilot's own events at most. */
export const MaxOwnEvents = 200;

const Stored = z.object({
  format: z.literal(EventFile.format),
  version: z.number().int().positive(),
  events: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string().min(1).max(ApiLimit.maxTourNameLength),
        ident: z.string().min(1).max(ApiLimit.maxIdentLength),
        startDate: z.iso.date().exactOptional(),
        endDate: z.iso.date().exactOptional(),
        recurrence: z.string().max(ApiLimit.maxRecurrenceLength),
        url: z.url().max(ApiLimit.maxUrlLength).nullable(),
        source: z.null(),
        arrivalUrl: z.url().max(ApiLimit.maxUrlLength).exactOptional(),
        alternates: z
          .array(z.string().min(1).max(ApiLimit.maxIdentLength))
          .max(ApiLimit.maxEventAlternates)
          .exactOptional(),
        note: z.string().max(ApiLimit.maxEventNoteLength).exactOptional(),
      }),
    )
    .max(MaxOwnEvents),
});

export class EventLibrary {
  constructor(private readonly folder: string) {}

  private get file(): string {
    return path.join(this.folder, EventFile.name);
  }

  async list(): Promise<CatalogEvent[]> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    const parsed = Stored.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.events : [];
  }

  async save(events: readonly CatalogEvent[]): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const body = { format: EventFile.format, version: EventFile.version, events };
    const temporary = `${this.file}.tmp`;
    await writeFile(temporary, `${JSON.stringify(body, null, JsonIndent)}\n`, 'utf8');
    await rename(temporary, this.file);
  }
}
