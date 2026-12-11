/**
 * The pilot's badges on disk (plan, awards slice 3): `badges.json` in the
 * data folder keeps two things. The facts of each recorded flight, read
 * once from its track (a cache: lost, they are read again); and which
 * badge levels the pilot has been told about, so a toast comes once.
 * The badges themselves are worked out from the history on every look.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { BadgeEvidence, FailureSystem, GlobeLine, type FlightFacts } from '@xtour/core';

const JsonIndent = 0;
const NotFoundCode = 'ENOENT';
const MaxSeen = 10_000;
const MaxFlights = 100_000;
const MaxText = 64;
const Saturday = 6;

export const BadgeFile = {
  name: 'badges.json',
  format: 'xtour-badges',
  /** 2: the facts of the recorder's badge telemetry (landings, failures). */
  version: 2,
} as const;

const Text = z.string().max(MaxText);
const StoredFacts = z.object({
  id: Text.nullable(),
  evidence: z.enum([BadgeEvidence.track, BadgeEvidence.logbook]),
  at: z.string().max(MaxText),
  localDay: Text.nullable(),
  weekday: z.number().int().min(0).max(Saturday).nullable(),
  from: Text,
  to: Text.nullable(),
  landings: z.number().int().min(0),
  touchdowns: z.number().int().min(0),
  hours: z.number().min(0),
  distanceNm: z.number().min(0),
  aircraftIcao: Text.nullable(),
  crashed: z.boolean(),
  crashAfterTakeoffSeconds: z.number().min(0).nullable(),
  lines: z.array(z.enum(GlobeLine)),
  places: z.array(Text),
  landingDetails: z
    .array(
      z.object({
        sinkRateFpm: z.number().nullable(),
        gForce: z.number().nullable().optional(),
        crosswindKnots: z.number().nullable(),
        night: z.boolean().nullable(),
        visibilitySm: z.number().nullable(),
        precipitation: z.number().nullable(),
        bounces: z.number().int().min(0),
        gearUp: z.boolean(),
      }),
    )
    .exactOptional(),
  groundTemperaturesC: z.array(z.number()).exactOptional(),
  failedInAir: z.array(z.enum(FailureSystem)).exactOptional(),
  enginesFailed: z.number().int().min(0).exactOptional(),
  engines: z.number().int().min(0).nullable().exactOptional(),
  fullStop: z.boolean().exactOptional(),
  offField: z.boolean().exactOptional(),
});

const Stored = z.object({
  format: z.literal(BadgeFile.format),
  version: z.number().int().positive(),
  /** Badge levels told, "grass-roots:2"; absent before the first look. */
  seen: z.array(Text).max(MaxSeen).optional(),
  /** Facts by recorded flight id; null: the flight earns nothing (teleport, replay). */
  flights: z.record(Text, StoredFacts.nullable()),
});

export interface BadgeRecords {
  /** Null before the first look: then every badge already earned is taken as told. */
  readonly seen: readonly string[] | null;
  readonly flights: Readonly<Record<string, FlightFacts | null>>;
}

export class BadgeStore {
  private written: Promise<unknown> = Promise.resolve();

  constructor(private readonly folder: string) {}

  private get file(): string {
    return path.join(this.folder, BadgeFile.name);
  }

  async read(): Promise<BadgeRecords> {
    await this.written;
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode)
        return { seen: null, flights: {} };
      throw error;
    }
    let parsed: ReturnType<typeof Stored.safeParse> | undefined;
    try {
      parsed = Stored.safeParse(JSON.parse(text));
    } catch {
      parsed = undefined;
    }
    if (parsed?.success === true) {
      // An older file's facts lack what newer badges need: read the flights again.
      const current = parsed.data.version >= BadgeFile.version;
      return { seen: parsed.data.seen ?? null, flights: current ? parsed.data.flights : {} };
    }
    await rename(this.file, path.join(this.folder, `badges.unreadable-${Date.now()}.json`));
    return { seen: null, flights: {} };
  }

  /** Writes both whole (through a temporary file), one write at a time. */
  write(records: BadgeRecords): Promise<void> {
    const next = this.written.then(async () => {
      await mkdir(this.folder, { recursive: true });
      const temporary = `${this.file}.tmp`;
      const ids = Object.keys(records.flights).slice(0, MaxFlights);
      const body = {
        format: BadgeFile.format,
        version: BadgeFile.version,
        ...(records.seen === null ? {} : { seen: records.seen.slice(0, MaxSeen) }),
        flights: Object.fromEntries(ids.map((id) => [id, records.flights[id] ?? null])),
      };
      await writeFile(temporary, `${JSON.stringify(body, null, JsonIndent)}\n`, 'utf8');
      await rename(temporary, this.file);
    });
    this.written = next.catch(() => undefined);
    return next;
  }
}
