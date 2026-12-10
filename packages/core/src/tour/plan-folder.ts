/**
 * A tour from a folder of flight plans the pilot put together: one plan per
 * leg (or one plan stopping at airports on its way, cut there), in any
 * order. The folder is one tour; each folder inside it is a tour of its own.
 *
 * The legs are put in the order they are flown by their airports (one lands
 * where the next departs). Where that leaves a choice (two plans leave the
 * same airport) the plan saved next wins, and plans saved together go by
 * name, numbers counted as numbers. Plans that do not join up are flagged:
 * the import adds a leg between them. Nothing here reads the disk.
 */
import { splitAtAirports, parsePlanFile, planFileFormat } from './plan-files';
import type { LnmplnPlan } from './lnmpln';
import { TourLimit } from './tour.constants';

/** A file of the folder: its path below the folder ('/' between folders). */
export interface FolderFile {
  readonly path: string;
  readonly text: string;
  readonly modifiedMs: number;
}

/** One leg's plan: `id` is the file's path, with the part number when it was cut. */
export interface FolderPlan {
  readonly id: string;
  readonly file: string;
  readonly modifiedMs: number;
  readonly plan: LnmplnPlan;
}

export interface PlanFolderGroup {
  /** The folder of this tour below the picked one; '' for the picked folder itself. */
  readonly folder: string;
  /** The folder's name, or the first and last airport when the name says nothing. */
  readonly suggestedName: string;
  /** The text of the folder's readme, description or Markdown files. */
  readonly description: string;
  /** In the order flown. */
  readonly plans: readonly FolderPlan[];
  /** Files that are not plans (pictures, archives, notes). */
  readonly skipped: readonly string[];
  /** Plan files that could not be read, with why. */
  readonly failed: readonly { readonly file: string; readonly message: string }[];
}

export const PlanFolderLimit = {
  /** Files read from a folder and the folders in it. */
  maxFiles: 2000,
  /** Plans saved within this of each other were saved together: their names decide. */
  sameTimeMs: 60_000,
} as const;

/** Folder names that say nothing of the tour ("New folder (2)"). */
const GenericFolderName =
  /^(new folder|нова папка|новая папка|untitled( folder)?|folder|папка|plans?|flight ?plans|tour|тур|neuer ordner|nouveau dossier)( ?\(\d+\)| \d+)?$/i;

/** Files whose text describes the tour. */
const DescriptionFile = /(^|\/)(readme|description|опис)(\.txt|\.md)?$|\.md$/i;

export const departureOf = (plan: FolderPlan): string =>
  plan.plan.departure.ident.trim().toUpperCase();
export const destinationOf = (plan: FolderPlan): string =>
  plan.plan.destination.ident.trim().toUpperCase();

const byName = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/** Saved first, or by name when saved together; a cut plan's parts in their order. */
function savedOrder(a: FolderPlan, b: FolderPlan): number {
  if (Math.abs(a.modifiedMs - b.modifiedMs) > PlanFolderLimit.sameTimeMs)
    return a.modifiedMs - b.modifiedMs;
  return byName(a.file, b.file) || byName(a.id, b.id);
}

/**
 * The plans in the order flown: each next one departs where the last
 * landed; among several, the one saved after it and soonest. A plan nothing
 * joins starts a new run: the first saved of those no other plan lands at.
 */
export function chainPlans(plans: readonly FolderPlan[]): FolderPlan[] {
  const left = [...plans].sort(savedOrder);
  const chain: FolderPlan[] = [];
  while (left.length > 0) {
    const last = chain.at(-1);
    const joining =
      last === undefined ? [] : left.filter((plan) => departureOf(plan) === destinationOf(last));
    const next =
      last === undefined || joining.length === 0
        ? (left.find(
            (plan) =>
              !left.some((other) => other !== plan && destinationOf(other) === departureOf(plan)),
          ) ?? left[0])
        : (joining.find((plan) => savedOrder(plan, last) > 0) ?? joining[0]);
    if (next === undefined) break;
    chain.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return chain;
}

/** Where a leg must be added: the indexes of plans that do not depart where the one before landed. */
export function chainGaps(plans: readonly FolderPlan[]): number[] {
  return plans.flatMap((plan, index) => {
    const before = plans[index - 1];
    return before !== undefined && departureOf(plan) !== destinationOf(before) ? [index] : [];
  });
}

/** Legs planned twice ("UKKK-UKLL"), in the order first met. */
export function duplicateLegs(plans: readonly FolderPlan[]): string[] {
  const seen = new Map<string, number>();
  for (const plan of plans) {
    const key = `${departureOf(plan)}-${destinationOf(plan)}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return [...seen].filter(([, count]) => count > 1).map(([key]) => key);
}

/** The aircraft type most of the plans name; null when none does. */
export function plansAircraftType(plans: readonly FolderPlan[]): string | null {
  const counts = new Map<string, number>();
  for (const { plan } of plans)
    if (plan.aircraftType !== undefined)
      counts.set(plan.aircraftType, (counts.get(plan.aircraftType) ?? 0) + 1);
  let best: string | null = null;
  for (const [type, count] of counts)
    if (best === null || count > (counts.get(best) ?? 0)) best = type;
  return best;
}

export function isGenericFolderName(name: string): boolean {
  return name.trim() === '' || GenericFolderName.test(name.trim());
}

const pointName = (point: LnmplnPlan['departure']): string =>
  (point.name ?? '').trim() || point.ident.trim().toUpperCase();

/** The name offered for a tour: its folder's, or "first – last airport". */
export function suggestedTourName(folderName: string, plans: readonly FolderPlan[]): string {
  const first = plans[0];
  const last = plans.at(-1);
  const name =
    !isGenericFolderName(folderName) || first === undefined || last === undefined
      ? folderName.trim()
      : `${pointName(first.plan.departure)} – ${pointName(last.plan.destination)}`;
  return name.slice(0, TourLimit.maxNameLength);
}

const folderOf = (path: string): string => {
  const slash = path.indexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
};

/**
 * The tours of a folder (`rootName` is its own name): its own files make
 * one, each folder in it another (with everything below it). Folders
 * without a plan are left out; the folder itself comes first.
 */
export function planFolderGroups(
  rootName: string,
  files: readonly FolderFile[],
  options: { readonly splitAtAirports: boolean },
): PlanFolderGroup[] {
  const byFolder = new Map<string, FolderFile[]>();
  for (const file of files.slice(0, PlanFolderLimit.maxFiles)) {
    const path = file.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const folder = folderOf(path);
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), { ...file, path }]);
  }
  const groups: PlanFolderGroup[] = [];
  const folders = [...byFolder.keys()].sort((a, b) =>
    a === '' ? -1 : b === '' ? 1 : byName(a, b),
  );
  for (const folder of folders) {
    const plans: FolderPlan[] = [];
    const skipped: string[] = [];
    const failed: { file: string; message: string }[] = [];
    const descriptions: string[] = [];
    for (const file of [...(byFolder.get(folder) ?? [])].sort((a, b) => byName(a.path, b.path))) {
      if (DescriptionFile.test(file.path)) {
        const text = file.text.trim();
        if (text !== '') descriptions.push(text);
        continue;
      }
      if (planFileFormat(file.path, file.text) === undefined) {
        skipped.push(file.path);
        continue;
      }
      try {
        const plan = parsePlanFile(file.path, file.text);
        const parts = options.splitAtAirports ? splitAtAirports(plan) : [plan];
        parts.forEach((part, index) =>
          plans.push({
            id: parts.length === 1 ? file.path : `${file.path}#${index + 1}`,
            file: file.path,
            modifiedMs: file.modifiedMs,
            plan: part,
          }),
        );
      } catch (error) {
        failed.push({
          file: file.path,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    if (plans.length === 0) continue;
    const ordered = chainPlans(plans).slice(0, TourLimit.maxStops);
    const name = folder === '' ? rootName : (folder.split('/').at(-1) ?? folder);
    groups.push({
      folder,
      suggestedName: suggestedTourName(name, ordered),
      description: descriptions.join('\n\n').slice(0, TourLimit.maxDescriptionLength),
      plans: ordered,
      skipped,
      failed,
    });
  }
  return groups;
}
