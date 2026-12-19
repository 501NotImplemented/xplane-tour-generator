/**
 * Recorded flights (M7): one file per flight in the application's
 * `flights` folder, named `<start time>-<id>.json` so the newest are found
 * without opening the old ones. Every file read passes the flight schema.
 * The tour being flown is remembered in `active-tour.json`.
 *
 * Flights are never deleted here: they are the evidence that tour progress
 * rests on. One is rewritten only when it was continued from a saved
 * situation: the joined flight holds its track up to that point (`replace`).
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  FlightEndReason,
  FailureSystem,
  FlightEventKind,
  FlightFormat,
  LegOutcome,
  RuleOutcome,
  ValidationRule,
  type FlightRecord,
  type FlightSummary,
  flightLandingStars,
} from '@xtour/core';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';
const MaxText = 512;
const MaxEvents = 10_000;
const MaxTrackPoints = 200_000;
/** Seven values; an eighth, indicated airspeed, since Phase 3. */
const TrackTupleMinLength = 7;
const TrackTupleMaxLength = 8;
const DefaultListLimit = 50;
const MaxListLimit = 500;
const MaxLatitude = 90;
const MaxLongitude = 180;

const values = <T extends Record<string, string>>(object: T) =>
  Object.values(object) as [T[keyof T], ...T[keyof T][]];
const Text = z.string().max(MaxText);

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === NotFoundCode) return false;
    throw error;
  }
}

const PendingResults = z.array(
  z.object({
    flightId: z.string().max(MaxText),
    tourId: z.string().max(MaxText),
    test: z.boolean(),
  }),
);
/** A stored flight's result that its tour has not taken yet. */
export type PendingResult = z.output<typeof PendingResults>[number];
const Place = z.object({
  latitude: z.number().min(-MaxLatitude).max(MaxLatitude),
  longitude: z.number().min(-MaxLongitude).max(MaxLongitude),
  ident: Text.nullable(),
  name: Text.nullable(),
});
const LegValidationSchema = z.object({
  tourId: z.uuid(),
  tourName: Text,
  legIndex: z.number().int().min(0),
  from: Text,
  to: Text,
  outcome: z.enum(values(LegOutcome)),
  diversionTo: Text.nullable(),
  rules: z
    .array(
      z.object({
        rule: z.enum(values(ValidationRule)),
        outcome: z.enum(values(RuleOutcome)),
        detail: Text.nullable(),
        segment: z.object({ fromSeconds: z.number(), toSeconds: z.number() }).exactOptional(),
      }),
    )
    .max(Object.keys(ValidationRule).length),
});

export const FlightSchema = z.object({
  format: z.literal(FlightFormat.name),
  formatVersion: z.literal(FlightFormat.version),
  id: z.uuid(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  endReason: z.enum(values(FlightEndReason)),
  startedAirborne: z.boolean(),
  aircraft: z
    .object({
      icao: Text,
      tailNumber: Text,
      relativePath: Text,
      maxWeightKg: z.number(),
      engines: z.number().int().min(0).exactOptional(),
      retractableGear: z.boolean().exactOptional(),
    })
    .nullable(),
  departure: Place,
  arrival: Place.nullable(),
  takeoffs: z.number().int().min(0),
  touchdowns: z.number().int().min(0),
  airborneSeconds: z.number().min(0),
  distanceNm: z.number().min(0),
  maxAltitudeFeet: z.number(),
  events: z
    .array(
      z.object({
        kind: z.enum(values(FlightEventKind)),
        at: z.number(),
        seconds: z.number().exactOptional(),
        rate: z.number().exactOptional(),
        distanceNm: z.number().exactOptional(),
        sinkRateFpm: z.number().exactOptional(),
        gForce: z.number().exactOptional(),
        crosswindKnots: z.number().exactOptional(),
        headwindKnots: z.number().exactOptional(),
        sunPitchDegrees: z.number().exactOptional(),
        temperatureC: z.number().exactOptional(),
        visibilitySm: z.number().exactOptional(),
        precipitation: z.number().exactOptional(),
        gearDown: z.boolean().exactOptional(),
        system: z.enum(values(FailureSystem)).exactOptional(),
        engine: z.number().int().min(0).exactOptional(),
        airborne: z.boolean().exactOptional(),
        latitude: z.number().exactOptional(),
        longitude: z.number().exactOptional(),
      }),
    )
    .max(MaxEvents),
  track: z
    .array(
      z
        .array(z.number())
        .min(TrackTupleMinLength)
        .max(TrackTupleMaxLength)
        .transform((point) => point as unknown as FlightRecord['track'][number]),
    )
    .max(MaxTrackPoints),
  validation: LegValidationSchema.nullable(),
  application: Text,
});

const ActiveTour = z.object({
  tourId: z.uuid().nullable(),
  testFly: z.boolean().default(false),
});

/** "2027-06-15T07:00:00.000Z" → "20270615-070000" */
const stamp = (iso: string): string =>
  iso.slice(0, 'YYYY-MM-DDTHH:mm:ss'.length).replace(/[-:]/g, '').replace('T', '-');

export function aircraftName(flight: Pick<FlightRecord, 'aircraft'>): string | null {
  const aircraft = flight.aircraft;
  if (aircraft === null) return null;
  const file = aircraft.relativePath.split(/[\\/]/).pop() ?? '';
  return aircraft.icao.trim() || file.replace(/\.acf$/i, '') || null;
}

export function summarizeFlight(flight: FlightRecord): FlightSummary {
  const validation = flight.validation;
  return {
    id: flight.id,
    startedAt: flight.startedAt,
    endedAt: flight.endedAt,
    endReason: flight.endReason,
    aircraft: aircraftName(flight),
    departure: flight.startedAirborne ? null : (flight.departure.ident ?? null),
    arrival: flight.arrival?.ident ?? null,
    distanceNm: flight.distanceNm,
    airborneSeconds: flight.airborneSeconds,
    landingStars: flightLandingStars(flight),
    validation:
      validation === null
        ? null
        : {
            tourId: validation.tourId,
            tourName: validation.tourName,
            legIndex: validation.legIndex,
            from: validation.from,
            to: validation.to,
            outcome: validation.outcome,
            diversionTo: validation.diversionTo,
          },
  };
}

export class FlightLibrary {
  constructor(readonly directory: string) {}

  private fileName(flight: Pick<FlightRecord, 'id' | 'startedAt'>): string {
    return `${stamp(flight.startedAt)}-${flight.id.toLowerCase()}${FlightFormat.fileExtension}`;
  }

  /**
   * Stores a new flight. Written to a temporary file first, so a crash
   * mid-write leaves no half flight behind; the name holds the flight's
   * id, so it never takes another flight's file.
   */
  async save(flight: FlightRecord): Promise<void> {
    await this.write(flight, false);
  }

  /** Stores an interrupted flight again, now with the part flown later. */
  async replace(flight: FlightRecord): Promise<void> {
    await this.write(flight, true);
  }

  private async write(flight: FlightRecord, overwrite: boolean): Promise<void> {
    const checked = FlightSchema.parse(flight);
    await mkdir(this.directory, { recursive: true });
    const file = path.join(this.directory, this.fileName(checked));
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, json(checked), 'utf8');
    if (!overwrite && (await exists(file))) {
      await rm(temporary, { force: true });
      throw Object.assign(new Error(`flight ${checked.id} is already stored`), { code: 'EEXIST' });
    }
    await rename(temporary, file);
  }

  /** Results of stored flights that their tours have not taken yet, oldest first. */
  async pending(): Promise<PendingResult[]> {
    try {
      const parsed = PendingResults.safeParse(JSON.parse(await readFile(this.pendingFile, 'utf8')));
      return parsed.success ? parsed.data : [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      if (error instanceof SyntaxError) return [];
      throw error;
    }
  }

  async addPending(result: PendingResult): Promise<void> {
    const kept = (await this.pending()).filter((entry) => entry.flightId !== result.flightId);
    await this.writePending([...kept, result]);
  }

  async removePending(flightId: string): Promise<void> {
    const all = await this.pending();
    const kept = all.filter((entry) => entry.flightId !== flightId);
    if (kept.length !== all.length) await this.writePending(kept);
  }

  private async writePending(results: readonly PendingResult[]): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    if (results.length === 0) {
      await rm(this.pendingFile, { force: true });
      return;
    }
    const temporary = `${this.pendingFile}.${randomUUID()}.tmp`;
    await writeFile(temporary, json(results), 'utf8');
    await rename(temporary, this.pendingFile);
  }

  private get pendingFile(): string {
    return path.join(this.directory, FlightFormat.pendingFile);
  }

  /** Newest first. */
  async list(limit = DefaultListLimit): Promise<FlightSummary[]> {
    const names = (await this.flightFiles()).sort().reverse();
    const summaries: FlightSummary[] = [];
    for (const name of names.slice(0, Math.min(limit, MaxListLimit))) {
      const flight = await this.read(name);
      if (flight !== undefined) summaries.push(summarizeFlight(flight));
    }
    return summaries;
  }

  async get(id: string): Promise<FlightRecord | undefined> {
    const suffix = `-${id.toLowerCase()}${FlightFormat.fileExtension}`;
    const name = (await this.flightFiles()).find((file) => file.endsWith(suffix));
    return name === undefined ? undefined : this.read(name);
  }

  async activeTour(): Promise<string | null> {
    return (await this.readActiveTour())?.tourId ?? null;
  }

  /** Whether the active tour is flown as the author's test. */
  async activeTestFly(): Promise<boolean> {
    return (await this.readActiveTour())?.testFly ?? false;
  }

  private async readActiveTour(): Promise<z.output<typeof ActiveTour> | undefined> {
    try {
      const text = await readFile(this.activeTourFile, 'utf8');
      const parsed = ActiveTour.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      if (error instanceof SyntaxError) return undefined;
      throw error;
    }
  }

  async setActiveTour(tourId: string | null, testFly = false): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    if (tourId === null) {
      await rm(this.activeTourFile, { force: true });
      return;
    }
    const temporary = `${this.activeTourFile}.${randomUUID()}.tmp`;
    await writeFile(temporary, json({ tourId, testFly }), 'utf8');
    await rename(temporary, this.activeTourFile);
  }

  private get activeTourFile(): string {
    return path.join(this.directory, FlightFormat.activeTourFile);
  }

  private async read(name: string): Promise<FlightRecord | undefined> {
    try {
      const parsed = FlightSchema.safeParse(
        JSON.parse(await readFile(path.join(this.directory, name), 'utf8')),
      );
      return parsed.success ? (parsed.data as FlightRecord) : undefined;
    } catch {
      return undefined;
    }
  }

  private async flightFiles(): Promise<string[]> {
    try {
      return (await readdir(this.directory, { withFileTypes: true }))
        .filter(
          (entry) =>
            entry.isFile() &&
            entry.name.endsWith(FlightFormat.fileExtension) &&
            entry.name !== FlightFormat.activeTourFile &&
            entry.name !== FlightFormat.pendingFile,
        )
        .map((entry) => entry.name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
  }
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, JsonIndent)}\n`;
}
