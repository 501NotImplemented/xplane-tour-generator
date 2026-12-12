/**
 * `xtg import-tours <folder> [options]`: imports downloaded community tours
 * into a tour library (plan, section 13). `<folder>` holds one folder per
 * tour, each with the author's plan files and a `meta.json`: where the tour
 * was published, its title, author, terms and cover (community-import.ts
 * in the API says what in a folder counts as a tour).
 *
 * Each tour keeps its origin and credits its author; the author's cover
 * becomes the tour's cover, credited to them. What was imported is noted
 * in `community-import.json` in the library's data folder, so a second run
 * imports only what is new. Try it with `--data <scratch folder>` first:
 * the tours go to that folder's library, not the application's.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ApiError,
  CommunityImport,
  UpdateTourInput,
  aircraftClassFor,
  medianLegNm,
  choosePlanSets,
  tourParts,
  withoutStop,
  type CommunityLeg,
  type CommunityPlanFile,
  type PlanSet,
  type TourApi,
} from '@xtour/api';
import {
  LnmplnError,
  LnmplnWaypointType,
  PlanFileExtensions,
  PlanFileMaxBytes,
  TourLimit,
  parsePlanFile,
  planFileText,
  type LnmplnPlan,
  AircraftClassId,
  type Tour,
  type TourOrigin,
} from '@xtour/core';

/** Folders of macOS archive leftovers, never plans. */
const SkippedFolders = new Set(['__MACOSX', '.git']);
/** Kinds of the download that are for MSFS only (photogrammetry, KML). */
const MsfsOnlyCategories = new Set(['msfs-only', 'tour-msfs-only']);
const StateFile = 'community-import.json';
const CoverFile = /^cover\.(webp|jpe?g|png)$/i;
const JsonIndent = 2;
const NameSeparator = ' – ';
/** Leg numbers in the names of route legs: 01, 02… */
const LegNumberDigits = 2;

export interface ImportToursOptions {
  readonly folder: string;
  /** Only these tour folders (their names). */
  readonly only?: readonly string[];
  /** Also import downloads made for MSFS only. */
  readonly msfsOnly: boolean;
  /** Stop after this many tour folders. */
  readonly limit?: number;
}

/** Options without a value. */
const Flags = new Set(['--msfs-only']);

/** Reads the options after the folder; undefined when they make no sense. */
export function parseImportToursArguments(
  args: readonly string[],
): (ImportToursOptions & { readonly data?: string; readonly report?: string }) | undefined {
  const [folder, ...rest] = args;
  if (folder === undefined || folder.startsWith('--')) return undefined;
  let data: string | undefined;
  let report: string | undefined;
  let only: string[] | undefined;
  let limit: number | undefined;
  let msfsOnly = false;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    const value = rest[index + 1];
    if (arg === '--msfs-only') msfsOnly = true;
    else if (value === undefined) return undefined;
    else if (arg === '--data') data = value;
    else if (arg === '--report') report = value;
    else if (arg === '--only') only = value.split(',').map((name) => name.trim());
    else if (arg === '--limit' && Number.isInteger(Number(value)) && Number(value) > 0)
      limit = Number(value);
    else return undefined;
    if (!Flags.has(arg ?? '')) index += 1;
  }
  return {
    folder,
    msfsOnly,
    ...(data === undefined ? {} : { data }),
    ...(report === undefined ? {} : { report }),
    ...(only === undefined ? {} : { only }),
    ...(limit === undefined ? {} : { limit }),
  };
}

/** The `meta.json` of a downloaded tour, as the download tool wrote it. */
interface TourMeta {
  readonly url: string;
  readonly title: string;
  readonly author: string | null;
  readonly authorUrl?: string | null;
  readonly description?: string | null;
  readonly version?: string | null;
  readonly aircraft?: string | null;
  readonly category?: string | null;
  readonly cover?: string | null;
  readonly license: string;
  readonly retrieved: string;
  readonly source: string;
  readonly routes?: string;
  /** The author's briefing of the tour by language code (an IVAO tour's introduction). */
  readonly briefings?: Readonly<Record<string, { readonly title: string; readonly text: string }>>;
  /** Briefings of single legs, found by their two airports; Markdown by language code. */
  readonly legBriefings?: readonly LegBriefing[];
}

interface LegBriefing {
  readonly from: string;
  readonly to: string;
  readonly booklet: Readonly<Record<string, string>>;
}

/**
 * The leg changes that give each leg of the tour its briefing: the first
 * briefing not used yet for the same two airports, so a route flown twice
 * gets both of its texts.
 */
export function legBooklets(
  legs: readonly { readonly from: string; readonly to: string }[],
  briefings: readonly LegBriefing[],
): { index: number; booklet: Record<string, string> }[] {
  const used = new Set<number>();
  const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();
  const changes: { index: number; booklet: Record<string, string> }[] = [];
  for (const [index, leg] of legs.entries()) {
    const found = briefings.findIndex(
      (briefing, at) => !used.has(at) && same(briefing.from, leg.from) && same(briefing.to, leg.to),
    );
    const briefing = briefings[found];
    if (briefing === undefined) continue;
    used.add(found);
    const booklet = Object.fromEntries(
      Object.entries(briefing.booklet)
        .filter(([, text]) => text.trim() !== '')
        .map(([language, text]) => [language, truncate(text, TourLimit.maxBookletLength)]),
    );
    if (Object.keys(booklet).length > 0) changes.push({ index, booklet });
  }
  return changes;
}

export interface ImportedTour {
  readonly id: string;
  readonly name: string;
  readonly legs: number;
  readonly warnings: number;
  /** Airports of the plans the database does not know, left out. */
  readonly droppedAirports: readonly string[];
  readonly cover: boolean;
  /** A stage of a long tour: the grand tour it belongs to. */
  readonly grandTourId?: string;
}

/** The ident in the API's message for an airport it does not know. */
const UnknownAirport = /^No airport (.+?) in the database/;

/**
 * Imports the legs; an airport the database does not know is left out
 * (withoutStop) and the import tried again. Undefined when no leg would
 * be left.
 */
async function importWithout(
  api: TourApi,
  legs: readonly CommunityLeg[],
  options: {
    readonly aircraftClass: AircraftClassId;
    readonly name: string;
    readonly origin: TourOrigin;
  },
): Promise<{ tour: Tour; warnings: number; dropped: string[] } | undefined> {
  const dropped: string[] = [];
  let current = [...legs];
  for (;;) {
    if (current.length === 0) return undefined;
    try {
      const result = await api.importPlans({
        ...options,
        plans: current.map((leg) => ({ file: { name: leg.file }, plan: leg.plan })),
      });
      return { tour: result.tour, warnings: result.warnings.length, dropped };
    } catch (error) {
      const ident = error instanceof ApiError ? UnknownAirport.exec(error.message)?.[1] : undefined;
      if (ident === undefined || dropped.includes(ident)) throw error;
      dropped.push(ident);
      current = withoutStop(current, ident);
    }
  }
}

export interface FolderReport {
  readonly folder: string;
  readonly title: string;
  readonly imported: readonly ImportedTour[];
  /** Sets left out, and why. */
  readonly skipped: readonly { readonly set: string; readonly reason: string }[];
  readonly unreadable: readonly string[];
  readonly error?: string;
}

async function planFiles(folder: string): Promise<{ files: CommunityPlanFile[]; bad: string[] }> {
  const files: CommunityPlanFile[] = [];
  const bad: string[] = [];
  const walk = async (relative: string): Promise<void> => {
    const entries = await readdir(path.join(folder, relative), { withFileTypes: true });
    for (const entry of entries) {
      const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SkippedFolders.has(entry.name)) await walk(child);
        continue;
      }
      const lower = entry.name.toLowerCase();
      if (!PlanFileExtensions.some((extension) => lower.endsWith(extension))) continue;
      const bytes = await readFile(path.join(folder, child));
      if (bytes.byteLength > PlanFileMaxBytes) {
        bad.push(`${child}: too large`);
        continue;
      }
      try {
        files.push({ path: child, plan: parsePlanFile(entry.name, planFileText(bytes)) });
      } catch (error) {
        if (!(error instanceof LnmplnError)) throw error;
        bad.push(`${child}: ${error.message}`);
      }
    }
  };
  await walk('');
  return { files, bad };
}

/** A leg known only by its airports (the A380 routes of a PDF). */
const airportLeg = (from: string, to: string): LnmplnPlan => {
  const end = (ident: string) => ({
    name: null,
    ident,
    type: LnmplnWaypointType.airport,
    latitude: Number.NaN,
    longitude: Number.NaN,
    altitudeFeet: null,
  });
  return {
    flightRules: null,
    cruiseFeet: null,
    departure: end(from),
    destination: end(to),
    waypoints: [],
    alternates: [],
  };
};

/** Route groups written out of a PDF: `{ groups: [{ title, flights: [{ from, to }] }] }`. */
async function routeSets(file: string): Promise<CommunityPlanFile[]> {
  const parsed = JSON.parse(await readFile(file, 'utf8')) as {
    groups: { title: string; flights: { from: string | null; to: string | null }[] }[];
  };
  return parsed.groups.flatMap((group) =>
    group.flights
      .filter((flight) => flight.from !== null && flight.to !== null)
      .map((flight, index) => ({
        path: `${group.title}/${String(index + 1).padStart(LegNumberDigits, '0')}.pln`,
        plan: airportLeg(flight.from ?? '', flight.to ?? ''),
      })),
  );
}

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

function tourName(title: string, set: PlanSet, sets: number, part: number, parts: number): string {
  const folderName = set.folder.split('/').at(-1) ?? '';
  // A folder named as the tour itself says nothing more.
  const named = folderName !== '' && !title.toLowerCase().includes(folderName.toLowerCase());
  const withFolder = sets > 1 && named ? `${title}${NameSeparator}${folderName}` : title;
  const suffix = parts > 1 ? ` (${part}/${parts})` : '';
  return `${truncate(withFolder, TourLimit.maxNameLength - suffix.length)}${suffix}`;
}

/**
 * The author's own text. The credit is the tour's origin, which the
 * application shows apart from the description.
 */
function description(meta: TourMeta): string {
  return truncate((meta.description ?? '').trim(), TourLimit.maxDescriptionLength);
}

/** The tour briefings within the tour's limits. */
function tourBriefings(
  briefings: NonNullable<TourMeta['briefings']>,
): Record<string, { title: string; text: string }> {
  return Object.fromEntries(
    Object.entries(briefings)
      .filter(([, briefing]) => briefing.text.trim() !== '')
      .map(([language, briefing]) => [
        language,
        {
          title: truncate(briefing.title, TourLimit.maxNameLength),
          text: truncate(briefing.text, TourLimit.maxBookletLength),
        },
      ]),
  );
}

/** Imports one tour folder; never throws for a bad tour, it reports it. */
export async function importTourFolder(api: TourApi, folder: string): Promise<FolderReport> {
  const meta = JSON.parse(
    await readFile(path.join(folder, CommunityImport.metaFile), 'utf8'),
  ) as TourMeta;
  const origin: TourOrigin = {
    site: meta.source,
    url: meta.url,
    title: truncate(meta.title, TourLimit.maxNameLength),
    author: meta.author ?? 'unknown',
    authorUrl: meta.authorUrl ?? null,
    license: meta.license,
    version: meta.version ?? null,
    retrievedAt: new Date(`${meta.retrieved}T00:00:00Z`).toISOString(),
  };
  const { files, bad } = await planFiles(folder);
  if (meta.routes !== undefined) files.push(...(await routeSets(path.join(folder, meta.routes))));
  const sets = choosePlanSets(files);
  // Every set is a tour: a flight of one or two legs (a sightseeing
  // flight) too, and a pack of single flights flown one after another.
  const wanted = sets;
  const skipped: { set: string; reason: string }[] = [];
  const imported: ImportedTour[] = [];
  const cover = (await readdir(folder)).find((name) => CoverFile.test(name));
  const coverBytes = cover === undefined ? undefined : await readFile(path.join(folder, cover));
  let aircraftClass: AircraftClassId = AircraftClassId.lightPiston;
  /** One tour of the folder; undefined, with the reason kept, when none is made. */
  const importOne = async (
    legs: readonly CommunityLeg[],
    name: string,
    where: string,
  ): Promise<ImportedTour | undefined> => {
    try {
      const made = await importWithout(api, legs, { aircraftClass, name, origin });
      if (made === undefined) {
        skipped.push({ set: where, reason: 'no leg left after unknown airports' });
        return undefined;
      }
      const { id } = made.tour;
      let coverSet = false;
      if (coverBytes !== undefined) {
        try {
          await api.setCover({ id, bytes: new Uint8Array(coverBytes) });
          coverSet = true;
        } catch (error) {
          // The tour stays, with its photo instead of the cover.
          if (!(error instanceof ApiError)) throw error;
        }
      }
      const base = {
        id,
        description: description(meta),
        tags: [CommunityImport.tag],
        ...(coverSet ? { coverCredit: `${origin.author}, ${origin.site}` } : {}),
      };
      const briefings = meta.briefings === undefined ? undefined : tourBriefings(meta.briefings);
      const legChanges = legBooklets(made.tour.legs, meta.legBriefings ?? []);
      const withBriefings = UpdateTourInput.safeParse({
        ...base,
        ...(briefings === undefined ? {} : { briefings }),
        ...(legChanges.length === 0 ? {} : { legs: legChanges }),
      });
      // Briefings the schema refuses are left out; the tour stays.
      await api.updateTour(withBriefings.success ? withBriefings.data : base);
      return {
        id,
        name,
        legs: made.tour.legs.length,
        warnings: made.warnings,
        droppedAirports: made.dropped,
        cover: coverSet,
      };
    } catch (error) {
      const message =
        error instanceof ApiError || error instanceof Error ? error.message : String(error);
      skipped.push({ set: where, reason: message });
      return undefined;
    }
  };
  for (const set of wanted) {
    aircraftClass = aircraftClassFor({
      aircraft: meta.aircraft,
      title: meta.title,
      description: meta.description,
      medianLegNm: medianLegNm(set.legs.map((leg) => leg.plan)),
    });
    const parts = tourParts(set.legs);
    for (const [index, partLegs] of parts.entries()) {
      const name = tourName(meta.title, set, wanted.length, index + 1, parts.length);
      const where = `${set.folder || '.'}${parts.length > 1 ? ` part ${index + 1}` : ''}`;
      if (partLegs.length <= CommunityImport.grandTourLegs) {
        const one = await importOne(partLegs, name, where);
        if (one !== undefined) imported.push(one);
        continue;
      }
      // A long tour stays whole, as its author laid it out, and is a grand tour too.
      const whole = await importOne(partLegs, name, where);
      if (whole === undefined) continue;
      try {
        const grand = await api.createAuthoredGrandTour({
          name,
          tourIds: [whole.id],
          source: `${origin.title} — ${origin.author}, ${origin.site}`,
          url: origin.url,
        });
        imported.push({ ...whole, grandTourId: grand.grandTour.id });
      } catch (error) {
        imported.push(whole);
        const message = error instanceof Error ? error.message : String(error);
        skipped.push({ set: `${where} grand tour`, reason: message });
      }
    }
  }
  return {
    folder: path.basename(folder),
    title: meta.title,
    imported,
    skipped,
    unreadable: bad,
  };
}

interface ImportState {
  /** Tour folder name → ids of the tours made from it. */
  readonly imported: Record<string, readonly string[]>;
}

/** Imports every tour folder under `options.folder` not imported before. */
export async function runImportTours(
  api: TourApi,
  dataFolder: string,
  options: ImportToursOptions,
  write: (text: string) => void,
): Promise<FolderReport[]> {
  const stateFile = path.join(dataFolder, StateFile);
  const state: ImportState = await readFile(stateFile, 'utf8')
    .then((text) => JSON.parse(text) as ImportState)
    .catch(() => ({ imported: {} }));
  const imported: Record<string, readonly string[]> = { ...state.imported };
  const names = (await readdir(options.folder, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => options.only === undefined || options.only.includes(name))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const reports: FolderReport[] = [];
  for (const name of names) {
    if (options.limit !== undefined && reports.length >= options.limit) break;
    if (imported[name] !== undefined) continue;
    const folder = path.join(options.folder, name);
    let meta: TourMeta;
    try {
      meta = JSON.parse(
        await readFile(path.join(folder, CommunityImport.metaFile), 'utf8'),
      ) as TourMeta;
    } catch {
      continue;
    }
    if (!options.msfsOnly && MsfsOnlyCategories.has(meta.category ?? '')) continue;
    const report = await importTourFolder(api, folder).catch((error: unknown): FolderReport => ({
      folder: name,
      title: meta.title,
      imported: [],
      skipped: [],
      unreadable: [],
      error: error instanceof Error ? error.message : String(error),
    }));
    reports.push(report);
    if (report.imported.length > 0) imported[name] = report.imported.map((tour) => tour.id);
    write(
      `${name}: ${report.imported.length} tour(s)` +
        `${report.skipped.length > 0 ? `, ${report.skipped.length} left out` : ''}` +
        `${report.error === undefined ? '' : `, failed: ${report.error}`}\n`,
    );
    await writeFile(stateFile, `${JSON.stringify({ imported }, null, JsonIndent)}\n`, 'utf8');
  }
  return reports;
}
