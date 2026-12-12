/**
 * The pilot's timetables (plan, section 22.1, "Timetables in many formats"):
 * one JSON file in the data folder, the lines as read, never the picture.
 * The timetables that come with the app are listed after them; the pilot's
 * changes to one are saved as a copy of their own.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  BuiltInTimetables,
  isBuiltInTimetable,
  LineReading,
  TimeBasis,
  TimetableFormat,
  TimetableLayout,
  type Timetable,
} from '@xtour/core';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';

export const TimetableFile = { name: 'timetables.json', format: 'xtour-timetables', version: 1 };
export const TimetableLimit = {
  maxTimetables: 200,
  maxLines: 500,
  maxText: 200,
  maxShortText: 40,
  minStops: 2,
  maxStops: 20,
} as const;

const text = z.string().trim().min(1).max(TimetableLimit.maxText);
const short = z.string().trim().min(1).max(TimetableLimit.maxShortText);
const ident = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{3,7}$/u)
  .transform((value) => value.toUpperCase());

const values = <Value extends string>(of: Readonly<Record<string, Value>>) =>
  z.enum(Object.values(of) as [Value, ...Value[]]);

export const TimetableLineSchema = z.object({
  from: text.describe('The departure city as printed'),
  to: text.describe('The arrival city as printed'),
  fromIdent: ident.nullable().describe('The airport the departure city was matched to; null: none'),
  toIdent: ident.nullable().describe('The airport the arrival city was matched to; null: none'),
  flightNumber: short.nullable(),
  aircraft: short
    .nullable()
    .default(null)
    .describe('The aircraft type as printed ("Ил-18"); null: not printed'),
  days: short.nullable().describe('As printed: "еж.", "1,3,5,7", "x6", "Mo-Fr"'),
  departs: short.nullable().describe('As printed: "15-45", "3:45 PM"'),
  arrives: short.nullable(),
  fare: short.nullable(),
  remarks: text.nullable(),
  reading: values(LineReading).describe('sure, unsure (ask the pilot) or unread'),
});

export const TimetableSchema = z.object({
  format: z.literal(TimetableFormat.name),
  formatVersion: z.number().int().positive(),
  id: z.uuid(),
  title: text,
  issuer: text.nullable(),
  validFrom: short.nullable(),
  validTo: short.nullable(),
  timeBasis: values(TimeBasis),
  currency: short.nullable(),
  layout: values(TimetableLayout),
  pictureName: text.nullable(),
  lines: z.array(TimetableLineSchema).min(1).max(TimetableLimit.maxLines),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const Stored = z.object({
  format: z.literal(TimetableFile.format),
  version: z.number().int().positive(),
  timetables: z.array(TimetableSchema).max(TimetableLimit.maxTimetables),
});

export class TimetableLibrary {
  constructor(private readonly folder: string) {}

  private get file(): string {
    return path.join(this.folder, TimetableFile.name);
  }

  /** The pilot's timetables, then those that come with the app. */
  async list(): Promise<Timetable[]> {
    return [...(await this.own()), ...BuiltInTimetables];
  }

  /** The timetables of the pilot's file. */
  private async own(): Promise<Timetable[]> {
    let body: string;
    try {
      body = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    const parsed = Stored.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data.timetables : [];
  }

  async get(id: string): Promise<Timetable | undefined> {
    return (await this.list()).find((timetable) => timetable.id === id);
  }

  async save(timetable: Timetable): Promise<void> {
    if (isBuiltInTimetable(timetable.id)) throw new Error('a timetable that comes with the app');
    const kept = (await this.own()).filter((existing) => existing.id !== timetable.id);
    if (kept.length >= TimetableLimit.maxTimetables) throw new Error('too many timetables');
    await this.write([...kept, timetable]);
  }

  private async write(timetables: readonly Timetable[]): Promise<void> {
    await mkdir(this.folder, { recursive: true });
    const body = { format: TimetableFile.format, version: TimetableFile.version, timetables };
    const temporary = `${this.file}.tmp`;
    await writeFile(temporary, `${JSON.stringify(body, null, JsonIndent)}\n`, 'utf8');
    await rename(temporary, this.file);
  }
}

/** A timetable as read from a picture or a page; an airport board names its origin once. */
export const ImportTimetableInput = z.object({
  id: z.uuid().optional().describe('A timetable to replace; absent: a new one'),
  title: text.describe('What it is: "Lviv airport, departures, winter 1964/65"'),
  issuer: text.nullable().default(null).describe('Who printed it, as printed'),
  validFrom: short.nullable().default(null),
  validTo: short.nullable().default(null),
  timeBasis: values(TimeBasis)
    .default(TimeBasis.unknown)
    .describe('local, moscow, utc, or unknown: ask the pilot when the timetable does not say'),
  currency: short.nullable().default(null),
  layout: values(TimetableLayout).describe(
    'airport-board: one airport, the origin in the heading; advert: routes, no times; ' +
      'system: an airline system timetable (city pairs, multi-stop flights); flight: one ' +
      "flight number's stops down the page; text: pasted tables, CSV, a PDF's text",
  ),
  pictureName: text.nullable().default(null).describe("The picture's file name, if known"),
  origin: z
    .object({ city: text, ident: ident.nullable() })
    .optional()
    .describe("An airport board's airport: the lines leave from it unless they name another"),
  lines: z
    .array(
      TimetableLineSchema.extend({
        from: text.optional(),
        fromIdent: ident.nullable().optional(),
        flightNumber: short.nullable().default(null),
        aircraft: short.nullable().default(null),
        days: short.nullable().default(null),
        departs: short.nullable().default(null),
        arrives: short.nullable().default(null),
        fare: short.nullable().default(null),
        remarks: text.nullable().default(null),
        reading: values(LineReading).default(LineReading.sure),
      }),
    )
    .max(TimetableLimit.maxLines)
    .default([]),
  flights: z
    .array(
      z.object({
        flightNumber: short.nullable().default(null),
        aircraft: short.nullable().default(null),
        days: short.nullable().default(null),
        remarks: text.nullable().default(null),
        reading: values(LineReading).default(LineReading.sure),
        stops: z
          .array(
            z.object({
              city: text.describe('As printed'),
              ident: ident.nullable().describe('The airport matched; null: none yet'),
              arrives: short
                .nullable()
                .default(null)
                .describe('Arrival there; null at the first stop'),
              departs: short
                .nullable()
                .default(null)
                .describe('Departure from there; null at the last'),
            }),
          )
          .min(TimetableLimit.minStops)
          .max(TimetableLimit.maxStops),
      }),
    )
    .max(TimetableLimit.maxLines)
    .default([])
    .describe(
      "Multi-stop flights (system timetables, a flight's route down the page): each flight its " +
        'stops in order; every leg becomes a line with the same flight number',
    ),
});
export type ImportTimetableInput = z.output<typeof ImportTimetableInput>;
