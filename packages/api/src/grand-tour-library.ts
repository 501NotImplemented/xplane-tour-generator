/**
 * Grand tours on disk (plan, section 3.10): one file per grand tour,
 * `grand-tours/<id>.json`, beside the tours folder. The stages are
 * ordinary tours of the tour library; a grand tour file keeps the area,
 * the filter and the ordered stage ids. A deleted grand tour is moved to
 * `trash/`, not erased; its stage tours stay in the library.
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  FolderScenery,
  AircraftClassId,
  AirlineTourStyle,
  GrandStageBy,
  GrandTourFormat,
  GrandTourLimit,
  type GrandTour,
  type TourCover,
  type TourPicture,
} from '@xtour/core';

const JsonIndent = 2;
const NotFoundCode = 'ENOENT';
const Uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const Idents = z.array(z.string().min(1));

export const GrandTourSchema = z.object({
  format: z.literal(GrandTourFormat.name),
  formatVersion: z.number().int().positive(),
  id: z.uuid(),
  name: z.string().min(1).max(GrandTourLimit.maxNameLength),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  request: z.object({
    countries: z.array(z.string()),
    polygon: z
      .array(
        z.tuple([
          z.number().min(-GrandTourLimit.maxLongitude).max(GrandTourLimit.maxLongitude),
          z.number().min(-GrandTourLimit.maxLatitude).max(GrandTourLimit.maxLatitude),
        ]),
      )
      .min(GrandTourLimit.minPolygonPoints)
      .max(GrandTourLimit.maxPolygonPoints)
      .exactOptional(),
    regions: z.array(z.string()),
    aircraftClass: z.enum(
      Object.values(AircraftClassId) as [AircraftClassId, ...AircraftClassId[]],
    ),
    start: z.string().min(1),
    returnHome: z.boolean(),
    stageLegs: z.number().int().min(GrandTourLimit.minStageLegs).max(GrandTourLimit.maxStageLegs),
    stageBy: z
      .enum(Object.values(GrandStageBy) as [GrandStageBy, ...GrandStageBy[]])
      .exactOptional(),
    stageHours: z
      .number()
      .min(GrandTourLimit.minStageHours)
      .max(GrandTourLimit.maxStageHours)
      .exactOptional(),
    skipVisited: z.boolean(),
    onlyInstalledScenery: z.boolean(),
    folderScenery: z.enum(FolderScenery).exactOptional(),
    avoidHubs: z.boolean(),
    allowClosed: z.boolean(),
    allowMilitary: z.boolean(),
    clearCustoms: z.boolean().exactOptional(),
  }),
  targets: Idents,
  unreachable: Idents,
  stages: z.array(
    z.object({ number: z.number().int().positive(), tourId: z.uuid(), idents: Idents }),
  ),
  replans: z.number().int().nonnegative(),
  airline: z
    .object({
      // Empty: the pilot's own route list.
      code: z.string(),
      name: z.string(),
      routes: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
      style: z
        .enum(Object.values(AirlineTourStyle) as [AirlineTourStyle, ...AirlineTourStyle[]])
        .exactOptional(),
      hub: z.string().min(1).exactOptional(),
      fleetClasses: z
        .array(z.enum(Object.values(AircraftClassId) as [AircraftClassId, ...AircraftClassId[]]))
        .exactOptional(),
      source: z.string().min(1).max(GrandTourLimit.maxSourceLength).exactOptional(),
    })
    .exactOptional(),
  authored: z
    .object({
      source: z.string().min(1).max(GrandTourLimit.maxSourceLength),
      url: z.url().max(GrandTourLimit.maxSourceLength).exactOptional(),
    })
    .exactOptional(),
  series: z.object({ id: z.string().min(1) }).exactOptional(),
});

export interface GrandTourSummary {
  readonly id: string;
  readonly name: string;
  readonly countries: readonly string[];
  /** An airline tour: the airline's name. */
  readonly airline?: string;
  /** A route someone else laid out: where it comes from. */
  readonly authored?: string;
  /** Made from a series template: the series' id. */
  readonly series?: string;
  readonly targets: number;
  readonly stages: number;
  readonly updatedAt: string;
}

/** A grand tour in the list, with what its stage tours say: for its card. */
export interface GrandTourListEntry extends GrandTourSummary {
  /** The first stage with a cover or a photo: the card's picture. */
  readonly pictureTour?:
    | {
        readonly id: string;
        readonly cover?: TourCover | undefined;
        readonly picture?: TourPicture | null | undefined;
      }
    | undefined;
  /** The airports in flying order, every stage's. */
  readonly route: readonly string[];
  readonly legs: number;
  readonly legsFlown: number;
  readonly totalNm: number;
  readonly aircraftClass?: AircraftClassId | undefined;
  /** Countries of the stops, in flying order, each once. */
  readonly stopCountries: readonly string[];
  readonly stagesDone: number;
}

export class GrandTourLibrary {
  constructor(readonly directory: string) {}

  private file(id: string): string {
    if (!Uuid.test(id)) throw new Error(`not a grand tour id: ${id}`);
    return path.join(this.directory, `${id.toLowerCase()}${GrandTourFormat.fileExtension}`);
  }

  /** Newest first; files that are not grand tours are skipped. */
  async list(): Promise<GrandTourSummary[]> {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return [];
      throw error;
    }
    const summaries: GrandTourSummary[] = [];
    for (const name of names) {
      if (!name.endsWith(GrandTourFormat.fileExtension)) continue;
      const parsed = GrandTourSchema.safeParse(
        JSON.parse(await readFile(path.join(this.directory, name), 'utf8').catch(() => 'null')),
      );
      if (!parsed.success) continue;
      const tour = parsed.data;
      summaries.push({
        id: tour.id,
        name: tour.name,
        countries: tour.request.countries,
        ...(tour.airline === undefined ? {} : { airline: tour.airline.name }),
        ...(tour.authored === undefined ? {} : { authored: tour.authored.source }),
        ...(tour.series === undefined ? {} : { series: tour.series.id }),
        targets: tour.targets.length,
        stages: tour.stages.length,
        updatedAt: tour.updatedAt,
      });
    }
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<GrandTour | undefined> {
    if (!Uuid.test(id)) return undefined;
    let text: string;
    try {
      text = await readFile(this.file(id), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return undefined;
      throw error;
    }
    return GrandTourSchema.parse(JSON.parse(text));
  }

  /** Writes a grand tour, new or changed. */
  async save(grandTour: GrandTour): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(
      this.file(grandTour.id),
      `${JSON.stringify(GrandTourSchema.parse(grandTour), null, JsonIndent)}\n`,
      'utf8',
    );
  }

  /** Moves the file to `trash/`; false when there was none. */
  async remove(id: string, now: Date): Promise<boolean> {
    const file = this.file(id);
    const trash = path.join(this.directory, GrandTourFormat.trashFolder);
    await mkdir(trash, { recursive: true });
    const stamp = now.toISOString().replace(/[-:.]/g, '');
    try {
      await rename(
        file,
        path.join(trash, `${id.toLowerCase()}-${stamp}${GrandTourFormat.fileExtension}`),
      );
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === NotFoundCode) return false;
      throw error;
    }
  }
}
