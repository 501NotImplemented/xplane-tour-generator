/**
 * The batch import of community tours (plan, section 13): a folder per
 * tour as it was downloaded, with the author's plan files and a `meta.json`
 * that says where the tour was published, by whom and under which terms.
 * This module decides what in such a folder is a tour; the command line
 * reads the files and saves the tours (apps/cli, `import-tours`).
 *
 * What the authors ship varies. The rules, in order:
 *
 * 1. Each folder holding plan files is a candidate tour. A plan saved in
 *    more than one format (an MSFS `.pln` and its Little Navmap copy) counts
 *    once; the original MSFS plan is kept.
 * 2. Files are flown in the order of their names (`2` before `10`). A file
 *    that stops at airports on its way is cut there, one leg each.
 * 3. A file that flies the whole route the other files fly leg by leg is
 *    left out.
 * 3a. Folders that join up into one route, each ending where the next
 *    starts (the stages of a tour, the parts of a series), are one tour; so are folders of short flights
 *    side by side (a pack: a country's sightseeing flights, an airline's
 *    routes), whether they join up or not. A stage whose file is named after its two ends
 *    ("VFR North Coates (EG0E) to Seething (EGSJ)") is one flight: the
 *    airfields on its way are what the pilot flies over. ("Etappe 1…",
 *    "Etappe 2…") are the stages of one tour, flown as one set.
 * 4. Folders that fly the same airports in the same order (versions for
 *    MSFS 2020 and 2024) count once.
 * 5. A set whose legs do not join up (one ends where the next does not
 *    start) at least half the time is a collection of single flights, not a
 *    pack of flights: they are flown one after another, each from near
 *    where the one before ended, with legs between them where they do not
 *    join. A set of fewer than `minLegs` legs is a short flight (a
 *    sightseeing flight), a tour of its own unless it is one of a pack.
 * 6. Flights of a pack too far apart to join by a leg start a new part.
 * 7. A tour of more than `grandTourLegs` legs stays whole and is a grand
 *    tour too, the whole tour its one stage.
 */
import {
  AircraftClasses,
  AircraftClassId,
  greatCircleDistanceNm,
  LnmplnWaypointType,
  TourLimit,
  splitAtAirports,
  type LnmplnPlan,
} from '@xtour/core';

export const CommunityImport = {
  /** The file next to the plans that says where they came from. */
  metaFile: 'meta.json',
  /** Fewer legs than this make a short flight, not a tour. */
  minLegs: 3,
  /** Legs of one tour: one fewer than its stops. */
  maxLegs: TourLimit.maxStops - 1,
  /** At least this share of joins missing: single flights. */
  collectionBreakShare: 0.5,
  /** Flights of a pack further apart than this are not joined by a leg... */
  maxGapNm: 300,
  /** ...nor further than this many typical legs of the pack. */
  gapPerLeg: 1.5,
  /** More legs than this: a grand tour too, the whole tour its one stage. */
  grandTourLegs: 60,
  tag: 'community',
} as const;

/** Preferred first: the format the author most likely saved. */
const FormatRank: readonly string[] = ['.pln', '.lnmpln', '.fms', '.gpx'];

export const PlanSetKind = {
  tour: 'tour',
  collection: 'collection',
  short: 'short',
} as const;
export type PlanSetKind = (typeof PlanSetKind)[keyof typeof PlanSetKind];

/** A plan file of the folder, read: its path relative to the folder. */
export interface CommunityPlanFile {
  readonly path: string;
  readonly plan: LnmplnPlan;
}

export interface CommunityLeg {
  /** The file the leg comes from. */
  readonly file: string;
  readonly plan: LnmplnPlan;
}

export interface PlanSet {
  /** The folder of the files, relative; '' for the tour's own folder. */
  readonly folder: string;
  readonly kind: PlanSetKind;
  readonly legs: readonly CommunityLeg[];
  /** Files left out: another format of the same plan, or the whole route. */
  readonly skipped: readonly string[];
  /** Places where a leg does not start where the one before ended. */
  readonly breaks: number;
}

const extensionOf = (file: string): string => {
  const dot = file.lastIndexOf('.');
  return dot < 0 ? '' : file.slice(dot).toLowerCase();
};
const folderOf = (file: string): string => {
  const slash = file.lastIndexOf('/');
  return slash < 0 ? '' : file.slice(0, slash);
};
const stemOf = (file: string): string => file.slice(0, file.length - extensionOf(file).length);

const naturalOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The airports a plan flies through, in order: its ends and the airports between. */
export function planAirports(plan: LnmplnPlan): string[] {
  return [
    plan.departure.ident,
    ...plan.waypoints
      .filter((point) => point.type === LnmplnWaypointType.airport)
      .map((point) => point.ident),
    plan.destination.ident,
  ].map((ident) => ident.toUpperCase());
}

function countBreaks(legs: readonly CommunityLeg[]): number {
  let breaks = 0;
  for (let index = 1; index < legs.length; index += 1) {
    const before = legs[index - 1]?.plan.destination.ident.toUpperCase();
    if (before !== legs[index]?.plan.departure.ident.toUpperCase()) breaks += 1;
  }
  return breaks;
}

/** Of a file's legs, this share flown already makes it a repeat. */
const RepeatShare = 0.7;

/** How many points tell one sightseeing loop from another. */
const LoopPoints = 3;

/**
 * A leg by its airports; a loop (back where it started) also by its first
 * points: Lukla over the Everest is not Lukla over Gokyo.
 */
function legKey(leg: CommunityLeg): string {
  const from = leg.plan.departure.ident.toUpperCase();
  const to = leg.plan.destination.ident.toUpperCase();
  if (from !== to) return `${from}>${to}`;
  const points = leg.plan.waypoints.slice(0, LoopPoints).map((point) => point.ident.toUpperCase());
  return `${from}>${to}:${points.join(' ')}`;
}

/**
 * Whether legs mostly fly what is already there, the same way: another
 * version of the same route. A way back (the same airports the other way
 * round) is not a repeat.
 */
function repeats(kept: readonly CommunityLeg[], legs: readonly CommunityLeg[]): boolean {
  if (legs.length === 0) return false;
  const flown = new Set(kept.map(legKey));
  return legs.filter((leg) => flown.has(legKey(leg))).length >= legs.length * RepeatShare;
}

/** Whether other legs, one after the other, fly from this leg's start to its end. */
function byway(legs: readonly CommunityLeg[], leg: CommunityLeg): boolean {
  const others = legs.filter((other) => other !== leg);
  const from = leg.plan.departure.ident.toUpperCase();
  const to = leg.plan.destination.ident.toUpperCase();
  // A sightseeing loop goes nowhere: no steps can stand for it.
  if (from === to) return false;
  for (let start = 0; start < others.length; start += 1) {
    if (others[start]?.plan.departure.ident.toUpperCase() !== from) continue;
    for (let end = start; end < others.length; end += 1) {
      const current = others[end];
      const next = others[end + 1];
      if (current === undefined) break;
      if (end > start && current.plan.destination.ident.toUpperCase() === to) return true;
      const joins =
        next !== undefined &&
        current.plan.destination.ident.toUpperCase() === next.plan.departure.ident.toUpperCase();
      if (!joins) break;
    }
  }
  return false;
}

/**
 * Files named in no useful order ("EHBK EHRD", "LFGW LFQV", "LFSG LFGW"…)
 * put in the order they are flown, when they join up into one route; in
 * the order of their names otherwise.
 */
function inFlyingOrder(
  files: readonly CommunityPlanFile[],
  split: ReadonlyMap<CommunityPlanFile, readonly CommunityLeg[]>,
): CommunityPlanFile[] {
  const ends = (file: CommunityPlanFile) => {
    const legs = split.get(file) ?? [];
    return {
      from: legs[0]?.plan.departure.ident.toUpperCase(),
      to: legs.at(-1)?.plan.destination.ident.toUpperCase(),
    };
  };
  if (countBreaks(files.flatMap((file) => split.get(file) ?? [])) === 0) return [...files];
  const arrivals = new Set(files.map((file) => ends(file).to));
  const first = files.find((file) => !arrivals.has(ends(file).from)) ?? files[0];
  const chain: CommunityPlanFile[] = [];
  const left = new Set(files);
  for (let file = first; file !== undefined;) {
    chain.push(file);
    left.delete(file);
    const at: string | undefined = ends(file).to;
    const next = [...left].filter((other) => ends(other).from === at);
    file = next.length === 1 ? next[0] : undefined;
  }
  return left.size === 0 ? chain : [...files];
}

const AlphaNumeric = /[A-Z0-9]/;

/** Whether a file's name has the ident as a word of its own ("…(EGSJ)", "EGSJ-EGSQ"). */
function namesIdent(path: string, ident: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1).toUpperCase();
  const wanted = ident.toUpperCase();
  if (wanted === '') return false;
  for (let at = name.indexOf(wanted); at >= 0; at = name.indexOf(wanted, at + 1)) {
    const before = name[at - 1] ?? ' ';
    const after = name[at + wanted.length] ?? ' ';
    if (!AlphaNumeric.test(before) && !AlphaNumeric.test(after)) return true;
  }
  return false;
}

/** A file named after its two ends: one flight, whatever airports lie on its way. */
function namedFlight(file: CommunityPlanFile): boolean {
  const from = file.plan.departure.ident;
  const to = file.plan.destination.ident;
  return (
    from.toUpperCase() !== to.toUpperCase() &&
    namesIdent(file.path, from) &&
    namesIdent(file.path, to)
  );
}

/** Where a leg starts or ends, for the miles between flights; same ident: no miles. */
function gapNm(from: LnmplnPlan['destination'], to: LnmplnPlan['departure']): number {
  if (from.ident.toUpperCase() === to.ident.toUpperCase()) return 0;
  const distance = greatCircleDistanceNm(from, to);
  return Number.isFinite(distance) ? distance : Infinity;
}

/**
 * Flights in the order that flies the fewest miles between them: the first
 * one first, then each time the one starting nearest to where the last one
 * ended. The legs a file is cut into stay together, in their order.
 */
function nearestFirst(legs: readonly CommunityLeg[]): CommunityLeg[] {
  const flights: CommunityLeg[][] = [];
  for (const leg of legs) {
    const last = flights.at(-1);
    if (last !== undefined && last[0]?.file === leg.file) last.push(leg);
    else flights.push([leg]);
  }
  const ordered: CommunityLeg[][] = [];
  const left = [...flights];
  for (let next = left.shift(); next !== undefined;) {
    ordered.push(next);
    const end = next.at(-1)?.plan.destination;
    let best = 0;
    let bestNm = Infinity;
    for (const [index, flight] of left.entries()) {
      const start = flight[0]?.plan.departure;
      const nm = end === undefined || start === undefined ? Infinity : gapNm(end, start);
      if (nm < bestNm) {
        best = index;
        bestNm = nm;
      }
    }
    next = left.splice(best, 1)[0];
  }
  return ordered.flat();
}

/** Whether a plan says where it starts and ends. */
function placedEnds(plan: LnmplnPlan): boolean {
  return [plan.departure, plan.destination].every(
    (point) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude),
  );
}

/** One folder's files: one format per plan, the whole-route file out, cut at airports. */
function folderSet(
  folder: string,
  files: readonly CommunityPlanFile[],
  /** Stages of their own folders: a file named after its ends is one flight. */
  stages = false,
): PlanSet {
  const skipped: string[] = [];
  const byStem = new Map<string, CommunityPlanFile>();
  for (const file of files) {
    const stem = stemOf(file.path).toLowerCase();
    const kept = byStem.get(stem);
    // The author's format first, unless it does not say where its ends
    // are (MSFS 2024 saves some airports by ident) and another one does.
    const rank = (entry: CommunityPlanFile): number => {
      const at = FormatRank.indexOf(extensionOf(entry.path));
      const format = at < 0 ? FormatRank.length : at;
      return placedEnds(entry.plan) ? format : format + FormatRank.length + 1;
    };
    if (kept === undefined || rank(file) < rank(kept)) {
      if (kept !== undefined) skipped.push(kept.path);
      byStem.set(stem, file);
    } else skipped.push(file.path);
  }
  let ordered = [...byStem.values()].sort((a, b) => naturalOrder.compare(a.path, b.path));
  // The whole route next to its legs ("WT Total", "Full route", "FULL Rhine
  // Tour"): longer than any other file, and its legs flown by the others.
  // The legs are kept; they carry the author's points for each flight.
  const split = new Map(
    ordered.map((file) => [
      file,
      (stages && namedFlight(file) ? [file.plan] : splitAtAirports(file.plan)).map((plan) => ({
        file: file.path,
        plan,
      })),
    ]),
  );
  const wholes = ordered.filter((file) => {
    const own = split.get(file) ?? [];
    const others = ordered.filter((other) => other !== file);
    const longest = Math.max(0, ...others.map((other) => split.get(other)?.length ?? 0));
    const rest = others.flatMap((other) => split.get(other) ?? []);
    // Covered by several files together, not by one: one would be another
    // version of the same route, not its legs.
    const byOne = others.some((other) => repeats(split.get(other) ?? [], own));
    return own.length > longest && longest > 0 && repeats(rest, own) && !byOne;
  });
  for (const whole of wholes) skipped.push(whole.path);
  ordered = ordered.filter((file) => !wholes.includes(file));
  ordered = inFlyingOrder(ordered, split);
  // The same route again for another simulator ("-MSFS2020", "-P3D", a
  // "FULL" file next to its parts): flown once. Joined after the first, it
  // would fly the route twice, with a leg from its end back to its start.
  const legs: CommunityLeg[] = [];
  for (const file of ordered) {
    const own = split.get(file) ?? [];
    // Another version, or the whole route the legs so far are part of
    // (a "week 2" folder with the whole tour's file in it).
    const variant = legs.length > 0 && (repeats(legs, own) || repeats(own, legs));
    if (variant) skipped.push(file.path);
    else legs.push(...own);
  }
  // A leg straight from the start to the end of legs that fly that way in
  // steps: the same route again, drawn as one line.
  for (const leg of [...legs]) {
    const shortcut =
      legs.filter((other) => other.file === leg.file).length === 1 && byway(legs, leg);
    if (shortcut) {
      legs.splice(legs.indexOf(leg), 1);
      skipped.push(leg.file);
    }
  }
  // Single flights: flown one after another, each from near where the one
  // before ended, the way between them as few miles as can be.
  const tooManyBreaks = (list: readonly CommunityLeg[]) =>
    countBreaks(list) >= (list.length - 1) * CommunityImport.collectionBreakShare;
  if (legs.length >= CommunityImport.minLegs && tooManyBreaks(legs)) {
    legs.splice(0, legs.length, ...nearestFirst(legs));
  }
  const breaks = countBreaks(legs);
  const kind =
    legs.length < CommunityImport.minLegs
      ? PlanSetKind.short
      : breaks >= (legs.length - 1) * CommunityImport.collectionBreakShare
        ? PlanSetKind.collection
        : PlanSetKind.tour;
  return { folder, kind, legs, skipped, breaks };
}

const parentOf = folderOf;

/** Stage folders side by side: one alone is just a folder. */
const MinStageFolders = 2;

/** How many plans a folder holds, a plan saved in several formats counted once. */
const planCount = (files: readonly CommunityPlanFile[]): number =>
  new Set(files.map((file) => stemOf(file.path).toLowerCase())).size;

/**
 * Folders of one plan each under the same folder, joined into one set when
 * they make a tour together (rule 3a); the folders each set is made of.
 */
function stageSets(
  byFolder: ReadonlyMap<string, readonly CommunityPlanFile[]>,
): { readonly set: PlanSet; readonly folders: readonly string[] }[] {
  // How many folders each folder holds: a country with one sightseeing
  // flight in it is not a pack of its own, the continent above it is.
  const children = new Map<string, Set<string>>();
  for (const folder of byFolder.keys()) {
    for (let child = folder; child !== ''; child = parentOf(child)) {
      const parent = parentOf(child);
      children.set(parent, (children.get(parent) ?? new Set()).add(child));
    }
  }
  const packOf = (folder: string): string => {
    let parent = parentOf(folder);
    while (parent !== '' && !byFolder.has(parent) && (children.get(parent)?.size ?? 0) === 1) {
      parent = parentOf(parent);
    }
    return parent;
  };
  const byParent = new Map<string, string[]>();
  const short = new Set<string>();
  for (const [folder, files] of byFolder) {
    if (folder === '') continue;
    const own = folderSet(folder, files).kind === PlanSetKind.short;
    if (own) short.add(folder);
    // Stages that join up are siblings; flights of a pack may sit deeper.
    const parent = own ? packOf(folder) : parentOf(folder);
    if (byFolder.has(parent)) continue;
    byParent.set(parent, [...(byParent.get(parent) ?? []), folder]);
  }
  const sets: { readonly set: PlanSet; readonly folders: readonly string[] }[] = [];
  for (const [parent, folders] of byParent) {
    if (folders.length < MinStageFolders) continue;
    const join = (list: readonly string[]): PlanSet => {
      const files = list.flatMap((folder) => byFolder.get(folder) ?? []);
      // A file named after its ends is one flight when each folder is a stage.
      const stages = list.every((folder) => planCount(byFolder.get(folder) ?? []) === 1);
      return folderSet(parent, files, stages);
    };
    // Stages that join up are one tour.
    const whole = join(folders);
    if (whole.breaks === 0) {
      sets.push({ set: whole, folders });
      continue;
    }
    // Flights of a pack (a sightseeing flight, an airline's route each) are
    // its legs even where they do not join; whole tours side by side that
    // happen to share an airport stay apart.
    const flights = folders.filter((folder) => short.has(folder));
    if (flights.length >= MinStageFolders) sets.push({ set: join(flights), folders: flights });
  }
  return sets;
}

/** What in a downloaded tour's folder is a tour (the rules at the top). */
export function choosePlanSets(files: readonly CommunityPlanFile[]): PlanSet[] {
  const byFolder = new Map<string, CommunityPlanFile[]>();
  for (const file of files) {
    const folder = folderOf(file.path);
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), file]);
  }
  const stages = stageSets(byFolder);
  const staged = new Set(stages.flatMap((stage) => stage.folders));
  const sets = stages.map((stage) => stage.set);
  sets.push(
    ...[...byFolder.entries()]
      .filter(([folder]) => !staged.has(folder))
      .map(([folder, inFolder]) => folderSet(folder, inFolder)),
  );
  sets.sort((a, b) => naturalOrder.compare(a.folder, b.folder));
  // Folders with the same route (MSFS 2020 and 2024 versions, a plan in
  // two formats): the first one is kept.
  const kept: PlanSet[] = [];
  for (const set of sets) if (!kept.some((other) => repeats(other.legs, set.legs))) kept.push(set);
  return kept;
}

/**
 * Legs cut into parts no longer than a tour may be. A leg that does not
 * start where the one before it ended gets a leg added in front of it on
 * import, so it counts twice. Where the way to it is longer than such a
 * tour flies (sightseeing flights round the world in one pack), a new part
 * starts there instead: no leg is added across an ocean.
 */
export function tourParts(
  legs: readonly CommunityLeg[],
  maxLegs: number = CommunityImport.maxLegs,
): CommunityLeg[][] {
  const lengths = legs
    .map((leg) => greatCircleDistanceNm(leg.plan.departure, leg.plan.destination))
    .filter((nm) => Number.isFinite(nm))
    .sort((a, b) => a - b);
  const typical = lengths[Math.floor(lengths.length * Half)] ?? 0;
  const longestGap = Math.max(CommunityImport.maxGapNm, typical * CommunityImport.gapPerLeg);
  const parts: CommunityLeg[][] = [];
  let part: CommunityLeg[] = [];
  let size = 0;
  for (const leg of legs) {
    const before = part.at(-1);
    const joins =
      before === undefined ||
      before.plan.destination.ident.toUpperCase() === leg.plan.departure.ident.toUpperCase();
    const gap =
      before === undefined ? 0 : greatCircleDistanceNm(before.plan.destination, leg.plan.departure);
    // Unknown positions (MSFS 2024 saves some airports by ident): no way to tell.
    const tooFar = !joins && Number.isFinite(gap) && gap > longestGap;
    // A gap: this leg and the one the import adds in front of it.
    const cost = joins ? 1 : 1 + 1;
    if (part.length > 0 && (tooFar || size + cost > maxLegs)) {
      parts.push(part);
      part = [];
      size = 0;
    }
    part.push(leg);
    size += part.length === 1 ? 1 : cost;
  }
  if (part.length > 0) parts.push(part);
  return parts;
}

/**
 * The legs without an airport the database does not know (closed since,
 * or only in another simulator): the legs to and from it become one, with
 * the airport as a point on the way when its position is known. At the
 * start or end of the tour, or at a gap, its leg is left out.
 */
export function withoutStop(legs: readonly CommunityLeg[], ident: string): CommunityLeg[] {
  const is = (point: { readonly ident: string }): boolean =>
    point.ident.toUpperCase() === ident.toUpperCase();
  const result: CommunityLeg[] = [];
  for (let index = 0; index < legs.length; index += 1) {
    const leg = legs[index] as CommunityLeg;
    const next = legs[index + 1];
    if (is(leg.plan.destination) && next !== undefined && is(next.plan.departure)) {
      const stop = leg.plan.destination;
      const between = Number.isFinite(stop.latitude)
        ? [{ ...stop, type: LnmplnWaypointType.user }]
        : [];
      result.push({
        file: leg.file,
        plan: {
          ...leg.plan,
          destination: next.plan.destination,
          waypoints: [...leg.plan.waypoints, ...between, ...next.plan.waypoints],
        },
      });
      index += 1;
    } else if (!is(leg.plan.departure) && !is(leg.plan.destination)) {
      result.push(leg);
    }
  }
  return result;
}

/**
 * Aircraft models: a name the author gives says which class flies the
 * tour. First match wins, so the more specific names come first.
 */
const AircraftModels: readonly (readonly [RegExp, AircraftClassId])[] = [
  [
    /\bH1[2-7]\d\b|\bEC1\d\d\b|\bR(22|44|66)\b|\bBell \d|Cabri|Robinson|Airbus H\d/i,
    AircraftClassId.helicopter,
  ],
  [/Savage|Pipistrel|Shock Ultra|Zlin Norden|\bIcon A5\b/i, AircraftClassId.ultralight],
  [
    /Carbon ?Cub|Super Cub|\bCub\b|Husky|Draco|Maule|Beaver|Otter\b(?! Twin)/i,
    AircraftClassId.stol,
  ],
  [/\bATR\b|Dash ?8|Q400|Saab 340|Twin Otter|Dornier 228/i, AircraftClassId.regionalTurboprop],
  [
    /King ?Air|\bTBM\b|PC-?12|PC-?6|Caravan|Cessna 208|Kodiak|Porter|\bDC-?3\b|\bC-?47\b/i,
    AircraftClassId.turboprop,
  ],
  [
    /\bA3[1-8]\d|A32NX|\bB?7[0-8]7\b|\bA2[02]\d|CRJ|\bE1[79]\d|Citation|Longitude|Concorde|Vision Jet|HondaJet|Eurofighter|Vulcan|Learjet|Phenom/i,
    AircraftClassId.jet,
  ],
  [
    /Cessna 1[5-8]\d|\bC1[5-8]\d\b|PA-?28|Piper|SR2[02]|Cirrus|DA-?[24]0|Bonanza|Mooney/i,
    AircraftClassId.lightPiston,
  ],
];

/**
 * Words that only hint at a class ("a bush trip", "airliner"): taken when
 * the tour's legs fit the class, since authors use them loosely.
 */
const AircraftWords: readonly (readonly [RegExp, AircraftClassId])[] = [
  [/helicopter/i, AircraftClassId.helicopter],
  [/float ?plane|seaplane|amphib/i, AircraftClassId.seaplane],
  [/ultralight|\bULM\b/i, AircraftClassId.ultralight],
  [/\bSTOL\b|\bbush\b/i, AircraftClassId.stol],
  [/turbo ?prop/i, AircraftClassId.turboprop],
  [/\bjets?\b|airliner|Boeing|Airbus/i, AircraftClassId.jet],
];

/** Classes picked by leg length alone, in order of preference. */
const ByLegLength: readonly AircraftClassId[] = [
  AircraftClassId.lightPiston,
  AircraftClassId.stol,
  AircraftClassId.ultralight,
  AircraftClassId.turboprop,
  AircraftClassId.regionalTurboprop,
  AircraftClassId.jet,
];

const legsFit = (classId: AircraftClassId, legNm: number): boolean => {
  const range = AircraftClasses[classId].legNm;
  return legNm >= range.min && legNm <= range.max;
};

const firstMatch = (
  table: readonly (readonly [RegExp, AircraftClassId])[],
  text: string | null | undefined,
): AircraftClassId | undefined =>
  text === null || text === undefined ? undefined : table.find(([word]) => word.test(text))?.[1];

/** What the author says about a tour, and how long its legs are. */
export interface AircraftHints {
  /** The aircraft the author names for the tour. */
  readonly aircraft?: string | null | undefined;
  readonly title?: string | null | undefined;
  readonly description?: string | null | undefined;
  /** The tour's median leg, nautical miles; null when it is not known. */
  readonly medianLegNm: number | null;
}

/**
 * The aircraft class of an imported tour:
 * 1. a model in the aircraft the author names, or in the title;
 * 2. a model or a hinting word in the description, when the legs fit
 *    the class (descriptions mention other aircraft too);
 * 3. the class whose legs fit the median leg;
 * 4. a light piston.
 */
export function aircraftClassFor(hints: AircraftHints): AircraftClassId {
  const named =
    firstMatch(AircraftModels, hints.aircraft) ??
    firstMatch(AircraftModels, hints.title) ??
    firstMatch(AircraftWords, hints.aircraft);
  if (named !== undefined) return named;
  const legNm = hints.medianLegNm;
  const fits = (classId: AircraftClassId | undefined): classId is AircraftClassId =>
    classId !== undefined && (legNm === null || legsFit(classId, legNm));
  for (const candidate of [
    firstMatch(AircraftWords, hints.title),
    firstMatch(AircraftModels, hints.description),
    firstMatch(AircraftWords, hints.description),
  ]) {
    if (fits(candidate)) return candidate;
  }
  if (legNm !== null && legNm > 0) {
    const byLength = ByLegLength.find((classId) => legsFit(classId, legNm));
    if (byLength !== undefined) return byLength;
    return legNm > AircraftClasses[AircraftClassId.jet].legNm.min
      ? AircraftClassId.jet
      : AircraftClassId.ultralight;
  }
  return AircraftClassId.lightPiston;
}

const Half = 0.5;

/** The median great-circle leg of plans whose ends have positions; null when none has. */
export function medianLegNm(plans: readonly LnmplnPlan[]): number | null {
  const lengths = plans
    .filter((plan) =>
      [plan.departure, plan.destination].every(
        (end) => Number.isFinite(end.latitude) && Number.isFinite(end.longitude),
      ),
    )
    .map((plan) => greatCircleDistanceNm(plan.departure, plan.destination))
    .sort((a, b) => a - b);
  if (lengths.length === 0) return null;
  // The two middle lengths (one and the same for an odd count), averaged.
  const middle = (lengths.length - 1) * Half;
  const low = lengths[Math.floor(middle)] as number;
  const high = lengths[Math.ceil(middle)] as number;
  return (low + high) * Half;
}
