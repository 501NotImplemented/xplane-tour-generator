/**
 * `xtg group-series [--data <dir>] [--skip <text>]… [--dry-run]`: joins
 * the tours of the library that are parts of one series ("Title (2/6)",
 * "Title Part 2", "Title Stage 6-10") into authored grand tours, each part
 * a stage (part-series.ts in the API). The tours themselves stay as they
 * are. A tour that is a stage of a grand tour already is left out, so a
 * second run adds only what is new. Needs no airport database.
 */
import { findPartSeries, type PartSeries, type SeriesTour, type TourApi } from '@xtour/api';
import type { GrandTourLibrary, TourLibrary } from '@xtour/api';

export interface GroupSeriesOptions {
  readonly data?: string;
  /** Series whose title holds one of these are left out (airline route packs). */
  readonly skip: readonly string[];
  /** Only tell what would be made. */
  readonly dryRun: boolean;
}

export function parseGroupSeriesArguments(args: readonly string[]): GroupSeriesOptions | undefined {
  let data: string | undefined;
  const skip: string[] = [];
  let dryRun = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    const value = args[index + 1];
    if (value === undefined) return undefined;
    if (arg === '--data') data = value;
    else if (arg === '--skip') skip.push(value);
    else return undefined;
    index += 1;
  }
  return { skip, dryRun, ...(data === undefined ? {} : { data }) };
}

export interface GroupSeriesResult {
  readonly series: readonly (PartSeries & { readonly grandTourId?: string })[];
  readonly failed: readonly { readonly name: string; readonly reason: string }[];
}

/** The series of the library not in a grand tour yet, made into grand tours. */
export async function runGroupSeries(
  stores: {
    readonly api: TourApi;
    readonly tours: TourLibrary;
    readonly grandTours: GrandTourLibrary;
  },
  options: GroupSeriesOptions,
  write: (text: string) => void,
): Promise<GroupSeriesResult> {
  const staged = new Set<string>();
  for (const summary of await stores.grandTours.list()) {
    const grand = await stores.grandTours.get(summary.id);
    for (const stage of grand?.stages ?? []) staged.add(stage.tourId);
  }
  const candidates: SeriesTour[] = [];
  for (const summary of (await stores.tours.list()).tours) {
    if (staged.has(summary.id)) continue;
    const tour = await stores.tours.get(summary.id);
    const from = tour?.stops[0]?.ident;
    const to = tour?.stops.at(-1)?.ident;
    if (tour === undefined || from === undefined || to === undefined) continue;
    candidates.push({
      id: tour.id,
      name: tour.name,
      from,
      to,
      ...(tour.origin === undefined || tour.origin === null ? {} : { origin: tour.origin }),
    });
  }
  const found = findPartSeries(candidates, options.skip);
  const series: (PartSeries & { grandTourId?: string })[] = [];
  const failed: { name: string; reason: string }[] = [];
  for (const entry of found) {
    write(`${options.dryRun ? '(dry run) ' : ''}${entry.name}: ${entry.tourIds.length} stages\n`);
    if (options.dryRun) {
      series.push(entry);
      continue;
    }
    try {
      const { grandTour } = await stores.api.createAuthoredGrandTour(entry);
      series.push({ ...entry, grandTourId: grandTour.id });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      failed.push({ name: entry.name, reason });
      write(`  not made: ${reason}\n`);
    }
  }
  write(
    `${series.length} series ${options.dryRun ? 'found' : 'made into grand tours'}` +
      `${failed.length > 0 ? `, ${failed.length} failed` : ''}.\n`,
  );
  return { series, failed };
}
