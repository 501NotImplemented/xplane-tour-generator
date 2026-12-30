/**
 * Tour series on disk (plan, section 13): one file per series,
 * `series/<id>.json`, beside the tours folder. The tours are ordinary tours
 * of the tour library; a series file keeps the template, so more tours can
 * be made later, and the saved tours by index. A deleted series is moved to
 * `trash/`, not erased; its tours stay in the library.
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  FolderScenery,
  AircraftClassId,
  GeneratorLimit,
  RouteTopology,
  SeriesFormat,
  SeriesLimit,
  StopSurface,
  type Series,
} from '@xtour/core';

import { LegRulesSchema, TourRulesSchema } from './rule-schema';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';
const Uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const Ident = z.string().min(1);
const enumOf = <T extends Record<string, string>>(values: T) =>
  z.enum(Object.values(values) as [T[keyof T], ...T[keyof T][]]);

export const SeriesSchema = z.object({
  format: z.literal(SeriesFormat.name),
  formatVersion: z.number().int().positive(),
  id: z.uuid(),
  name: z.string().min(1).max(SeriesLimit.maxNameLength),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  template: z.object({
    name: z.string().min(1).max(SeriesLimit.maxNameLength),
    aircraftClass: enumOf(AircraftClassId),
    topology: enumOf(RouteTopology),
    stops: z.number().int().min(0).max(GeneratorLimit.maxStops),
    spokeStops: z.number().int().min(1).max(GeneratorLimit.maxSpokeStops).exactOptional(),
    countries: z.array(z.string()).max(SeriesLimit.maxCountries),
    base: Ident.exactOptional(),
    radiusNm: z.number().positive().max(SeriesLimit.maxRadiusNm).exactOptional(),
    departures: z.array(Ident).max(SeriesLimit.maxDepartures),
    stopSurface: enumOf(StopSurface).exactOptional(),
    sceneryOnly: z.boolean(),
    folderScenery: enumOf(FolderScenery).exactOptional(),
    clearCustoms: z.boolean().exactOptional(),
    distinctStops: z.boolean(),
    skipVisited: z.boolean(),
    avoidHubs: z.boolean().exactOptional(),
    allowClosed: z.boolean(),
    allowMilitary: z.boolean(),
    legMinNm: z.number().positive().exactOptional(),
    legMaxNm: z.number().positive().exactOptional(),
    seed: z.number().int().nonnegative(),
    plannedAt: z.iso.datetime({ offset: true }),
    rules: TourRulesSchema.exactOptional(),
    legRules: LegRulesSchema.exactOptional(),
  }),
  tours: z.array(z.object({ index: z.number().int().nonnegative(), tourId: z.uuid() })),
  planned: z.number().int().nonnegative().max(SeriesLimit.maxIndex),
});

export interface SeriesSummary {
  readonly id: string;
  readonly name: string;
  readonly countries: readonly string[];
  readonly base: string | null;
  readonly tours: number;
  readonly updatedAt: string;
}

export class SeriesLibrary {
  constructor(readonly directory: string) {}

  private file(id: string): string {
    if (!Uuid.test(id)) throw new Error(`not a series id: ${id}`);
    return path.join(this.directory, `${id.toLowerCase()}${SeriesFormat.fileExtension}`);
  }

  /** Newest first; files that are not series are skipped. */
  async list(): Promise<SeriesSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    const summaries: SeriesSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(SeriesFormat.fileExtension)) continue;
      const parsed = SeriesSchema.safeParse(
        JSON.parse(await readFile(path.join(this.directory, name), 'utf8').catch(() => 'null')),
      );
      if (!parsed.success) continue;
      const series = parsed.data;
      summaries.push({
        id: series.id,
        name: series.name,
        countries: series.template.countries,
        base: series.template.base ?? null,
        tours: series.tours.length,
        updatedAt: series.updatedAt,
      });
    }
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Series | undefined> {
    if (!Uuid.test(id)) return undefined;
    let text: string;
    try {
      text = await readFile(this.file(id), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
    return SeriesSchema.parse(JSON.parse(text));
  }

  /** Writes a series, new or changed. */
  async save(series: Series): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(
      this.file(series.id),
      `${JSON.stringify(SeriesSchema.parse(series), null, JsonIndent)}\n`,
      'utf8',
    );
  }

  /** Moves the file to `trash/`; false when there was none. */
  async remove(id: string, now: Date): Promise<boolean> {
    const file = this.file(id);
    const trash = path.join(this.directory, SeriesFormat.trashFolder);
    await mkdir(trash, { recursive: true });
    const stamp = now.toISOString().replace(/[-:.]/g, '');
    try {
      await rename(
        file,
        path.join(trash, `${id.toLowerCase()}-${stamp}${SeriesFormat.fileExtension}`),
      );
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return false;
      throw error;
    }
  }
}
