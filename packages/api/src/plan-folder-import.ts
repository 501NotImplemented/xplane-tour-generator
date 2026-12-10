/**
 * Reading a folder of flight plans from disk, and what a folder's tours
 * would be: the legs in their order, what does not join up, which legs the
 * logbooks have already, and the tour made of the folder before. The tour
 * itself is made by TourApi.importPlanFolder.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  chainGaps,
  departureOf,
  destinationOf,
  duplicateLegs,
  icaoTypeClass,
  PlanFileExtensions,
  PlanFileMaxBytes,
  planFileText,
  PlanFolderLimit,
  plansAircraftType,
  type AircraftClassId,
  type AircraftProfile,
  type FolderFile,
  type FolderPlan,
  type LogbookEntry,
  type PlanFolderGroup,
  type TourSummary,
} from '@xtour/core';

/** Below the picked folder, folders this deep are read. */
const MaxDepth = 4;
const MillisecondsPerDay = 86_400_000;
const DayLength = 'YYYY-MM-DD'.length;
const DescriptionName = /^(readme|description|опис)(\.txt|\.md)?$|\.md$/i;

/**
 * The files of a folder and the folders in it: plans and descriptions with
 * their text, anything else by name only (to say it was skipped).
 */
export async function readPlanFolder(folder: string): Promise<FolderFile[]> {
  const files: FolderFile[] = [];
  const walk = async (below: string, depth: number): Promise<void> => {
    let names: string[];
    try {
      names = await readdir(path.join(folder, below));
    } catch {
      return;
    }
    for (const name of names.sort()) {
      if (files.length >= PlanFolderLimit.maxFiles) return;
      const relative = below === '' ? name : `${below}/${name}`;
      const full = path.join(folder, relative);
      const info = await stat(full).catch(() => undefined);
      if (info === undefined) continue;
      if (info.isDirectory()) {
        if (depth < MaxDepth) await walk(relative, depth + 1);
        continue;
      }
      if (!info.isFile()) continue;
      const lower = name.toLowerCase();
      const readable =
        info.size <= PlanFileMaxBytes &&
        (PlanFileExtensions.some((extension) => lower.endsWith(extension)) ||
          DescriptionName.test(name));
      const text = readable
        ? planFileText(new Uint8Array(await readFile(full).catch(() => Buffer.alloc(0))))
        : '';
      files.push({ path: relative, text, modifiedMs: info.mtimeMs });
    }
  };
  await walk('', 0);
  return files;
}

/** A folder's path as tours keep it, to compare (Windows paths ignore case). */
export function folderKey(folder: string): string {
  const resolved = path.resolve(folder).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/** The airports of the tour the plans make, gaps joined. */
export function plansRoute(plans: readonly FolderPlan[]): string[] {
  const route: string[] = [];
  for (const plan of plans) {
    if (route.at(-1) !== departureOf(plan)) route.push(departureOf(plan));
    route.push(destinationOf(plan));
  }
  return route;
}

export interface FlownPlan {
  /** The plan's place in the tour's plans. */
  readonly leg: number;
  /** "2026-12-06": the day the logbook has it. */
  readonly date: string;
  readonly entry: LogbookEntry;
}

/**
 * The plans the logbooks have flown already: a flight between the same
 * airports with a landing, dated no earlier than a day before the plan was
 * saved (an old flight of the same route does not count). Each logbook line
 * counts once, the earliest first.
 */
export function flownPlans(
  plans: readonly FolderPlan[],
  entries: readonly LogbookEntry[],
): FlownPlan[] {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  const used = new Set<LogbookEntry>();
  return plans.flatMap((plan, leg) => {
    const earliest = new Date(Math.max(0, plan.modifiedMs - MillisecondsPerDay))
      .toISOString()
      .slice(0, DayLength);
    const entry = sorted.find(
      (line) =>
        !used.has(line) &&
        line.landings > 0 &&
        line.from === departureOf(plan) &&
        line.to === destinationOf(plan) &&
        line.date >= earliest,
    );
    if (entry === undefined) return [];
    used.add(entry);
    return [{ leg, date: entry.date, entry }];
  });
}

/** The tour made of this folder before, or one with the same airports. */
export function existingTour(
  tours: readonly TourSummary[],
  folder: string | null,
  plans: readonly FolderPlan[],
): { readonly tour: TourSummary; readonly sameFolder: boolean } | undefined {
  if (folder !== null) {
    const key = folderKey(folder);
    const same = tours.find(
      (tour) => tour.sourceFolder !== undefined && folderKey(tour.sourceFolder) === key,
    );
    if (same !== undefined) return { tour: same, sameFolder: true };
  }
  const route = plansRoute(plans).join(' ');
  const twin = tours.find((tour) => tour.route.join(' ') === route);
  return twin === undefined ? undefined : { tour: twin, sameFolder: false };
}

export interface PlanFolderLeg {
  /** The plan's id: its file, with the part number when the file was cut. */
  readonly id: string;
  readonly file: string;
  readonly from: string;
  readonly to: string;
  readonly fromName: string;
  readonly toName: string;
}

export interface PlanFolderTour {
  /** Below the picked folder; '' for the folder itself. */
  readonly folder: string;
  readonly suggestedName: string;
  readonly description: string;
  readonly legs: readonly PlanFolderLeg[];
  /** Legs that do not depart where the one before landed: a leg is added before each. */
  readonly gaps: readonly number[];
  /** Legs planned twice ("UKKK-UKLL"). */
  readonly duplicates: readonly string[];
  readonly skipped: readonly string[];
  readonly failed: readonly { readonly file: string; readonly message: string }[];
  /** The ICAO type most plans name, its class, and a profile of that type. */
  readonly aircraftType: string | null;
  readonly aircraftClass: AircraftClassId | null;
  readonly profileId: string | null;
  readonly profileName: string | null;
  /** Legs the logbooks have flown already. */
  readonly flown: readonly { readonly leg: number; readonly date: string }[];
  /** The tour made of this folder before (sameFolder) or one of the same airports. */
  readonly existing: {
    readonly tourId: string;
    readonly name: string;
    readonly sameFolder: boolean;
    readonly legs: number;
    readonly legsFlown: number;
  } | null;
}

export interface PlanFolderPreview {
  /** The folder on disk; null for files given by the page. */
  readonly folder: string | null;
  readonly name: string;
  readonly tours: readonly PlanFolderTour[];
}

/** What one group of a folder would be as a tour. */
export function planFolderTour(
  group: PlanFolderGroup,
  context: {
    readonly folder: string | null;
    readonly tours: readonly TourSummary[];
    readonly profiles: readonly AircraftProfile[];
    readonly entries: readonly LogbookEntry[];
  },
): PlanFolderTour {
  const type = plansAircraftType(group.plans);
  const profile =
    type === null
      ? undefined
      : context.profiles.find((entry) => entry.aircraftType?.trim().toUpperCase() === type);
  const existing = existingTour(
    context.tours,
    context.folder === null ? null : path.join(context.folder, group.folder),
    group.plans,
  );
  return {
    folder: group.folder,
    suggestedName: group.suggestedName,
    description: group.description,
    legs: group.plans.map((plan) => ({
      id: plan.id,
      file: plan.file,
      from: departureOf(plan),
      to: destinationOf(plan),
      fromName: plan.plan.departure.name ?? '',
      toName: plan.plan.destination.name ?? '',
    })),
    gaps: chainGaps(group.plans),
    duplicates: duplicateLegs(group.plans),
    skipped: group.skipped,
    failed: group.failed,
    aircraftType: type,
    aircraftClass: profile?.aircraftClass ?? (type === null ? null : (icaoTypeClass(type) ?? null)),
    profileId: profile?.id ?? null,
    profileName: profile?.name ?? null,
    flown: flownPlans(group.plans, context.entries).map(({ leg, date }) => ({ leg, date })),
    existing:
      existing === undefined
        ? null
        : {
            tourId: existing.tour.id,
            name: existing.tour.name,
            sameFolder: existing.sameFolder,
            legs: Math.max(0, existing.tour.route.length - 1),
            legsFlown: existing.tour.legsFlown ?? 0,
          },
  };
}
