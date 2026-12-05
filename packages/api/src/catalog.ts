/**
 * The community catalog's index (plan, section 13, "Community catalog"):
 * one `index.json` beside the `.xtour` packages in a public repository.
 * The application reads it over HTTPS and fetches a package only when the
 * user downloads it, checking its size and SHA-256 against the index.
 *
 * The index is made from the packages themselves (`buildCatalogIndex`), so
 * it cannot say anything the packages do not; the catalog's CI builds it
 * again and refuses a pull request whose index differs.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { CatalogPaths, summarizeTour, type Tour } from '@xtour/core';
import { DefaultLicense, ManifestBound, PackageLimit } from './tour-package.constants';
import { PackageError, readPackage } from './tour-package';

export const CatalogFormat = {
  name: 'xtour-catalog',
  version: 1,
  indexFile: CatalogPaths.indexFile,
  toursFolder: CatalogPaths.toursFolder,
  /** What a description is cut to in the index. */
  descriptionLength: 500,
  /** Forum threads a tour may link to (plan: "Community channels"). */
  forumHost: 'forums.x-plane.org',
} as const;

const Sha256 = /^[0-9a-f]{64}$/;
const Text = z.string().max(ManifestBound.text);
const Code = z.string().max(ManifestBound.code);
const Word = z.string().max(ManifestBound.word);
/** A path inside the catalog: no "..", no absolute path, no backslash. */
const RelativePath = z
  .string()
  .max(ManifestBound.text)
  .regex(/^(?!\/)(?!.*\.\.)(?!.*\\)[\p{L}\p{N}_./-]+\.xtour$/u);

export const CatalogEntrySchema = z.object({
  id: z.uuid(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: Text,
  /** The tour's name by language, where the author gave one. */
  titles: z.record(Code, Text),
  description: z.string().max(CatalogFormat.descriptionLength),
  authors: z.array(Text).max(ManifestBound.list),
  license: Code,
  /** Languages the briefing is written in. */
  languages: z.array(Code).max(ManifestBound.list),
  countries: z.array(Code).max(ManifestBound.countries),
  aircraftClass: Word,
  type: Word,
  route: z.array(Code).max(PackageLimit.maxFiles),
  legs: z.number().int().nonnegative(),
  totalNm: z.number().nonnegative(),
  flightMinutes: z.number().nonnegative(),
  days: z.number().int().nonnegative(),
  tags: z.array(Word).max(ManifestBound.list),
  updatedAt: z.iso.datetime({ offset: true }),
  package: z.object({ path: RelativePath, sha256: z.string().regex(Sha256), bytes: z.number() }),
});
type CatalogEntry = z.output<typeof CatalogEntrySchema>;

export const CatalogIndex = z.object({
  format: z.literal(CatalogFormat.name),
  formatVersion: z.literal(CatalogFormat.version),
  name: Text,
  generatedAt: z.iso.datetime({ offset: true }),
  tours: z.array(CatalogEntrySchema).max(ManifestBound.countries * ManifestBound.list),
});
export type CatalogIndex = z.output<typeof CatalogIndex>;

export const CatalogProblemCode = {
  /** Not a readable `.xtour` package. */
  badPackage: 'bad-package',
  /** Two packages carry the same tour id. */
  duplicateId: 'duplicate-id',
  /** The package names no author: CC BY asks to credit one. */
  noAuthor: 'no-author',
  /** Only the default licence is accepted in the shared catalog. */
  license: 'license',
  /** A file path the index cannot carry: outside `tours/`, or odd characters. */
  badPath: 'bad-path',
  /** An airport the reference data does not know. */
  unknownAirport: 'unknown-airport',
} as const;
export type CatalogProblemCode = (typeof CatalogProblemCode)[keyof typeof CatalogProblemCode];

export interface CatalogProblem {
  readonly path: string;
  readonly code: CatalogProblemCode;
  readonly detail: string;
}

export interface CatalogPackageFile {
  /** Path inside the catalog, with forward slashes: "tours/hessen-loop.xtour". */
  readonly path: string;
  readonly bytes: Uint8Array;
}

export const sha256Hex = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

/** The index entry of a tour from its package. */
export function catalogEntry(tour: Tour, file: CatalogPackageFile, license: string): CatalogEntry {
  const summary = summarizeTour(tour);
  const description = tour.description.trim();
  return {
    id: tour.id,
    version: tour.version,
    name: tour.name,
    titles: { ...summary.titles },
    description:
      description.length > CatalogFormat.descriptionLength
        ? `${description.slice(0, CatalogFormat.descriptionLength - 1)}…`
        : description,
    authors: tour.author.name === null ? [] : [tour.author.name],
    license,
    languages: Object.entries(tour.briefings ?? {})
      .filter(([, briefing]) => briefing.text.trim() !== '')
      .map(([language]) => language)
      .sort(),
    countries: [...summary.countries],
    aircraftClass: tour.aircraft.classId,
    type: tour.type,
    route: [...summary.route],
    legs: tour.legs.length,
    totalNm: Math.round(tour.totals.totalNm),
    flightMinutes: Math.round(tour.totals.flightMinutes),
    days: tour.totals.days,
    tags: [...tour.tags],
    updatedAt: tour.updatedAt,
    package: { path: file.path, sha256: sha256Hex(file.bytes), bytes: file.bytes.byteLength },
  };
}

export interface BuildCatalogOptions {
  readonly name: string;
  readonly now: Date;
  /** Whether the reference airport data knows an ident; absent: not checked. */
  readonly knows?: (ident: string) => boolean;
}

/**
 * The index of a catalog's packages, with what is wrong with them. A
 * package with a problem is left out of the index; the catalog's CI fails
 * when there is any problem.
 */
export function buildCatalogIndex(
  files: readonly CatalogPackageFile[],
  options: BuildCatalogOptions,
): { index: CatalogIndex; problems: CatalogProblem[] } {
  const problems: CatalogProblem[] = [];
  const entries: CatalogEntry[] = [];
  const seen = new Map<string, string>();
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    const problem = (code: CatalogProblemCode, detail: string) =>
      problems.push({ path: file.path, code, detail });
    if (
      !file.path.startsWith(`${CatalogFormat.toursFolder}/`) ||
      !RelativePath.safeParse(file.path).success
    ) {
      problem(CatalogProblemCode.badPath, file.path);
      continue;
    }
    let read;
    try {
      read = readPackage(file.bytes);
    } catch (error) {
      problem(
        CatalogProblemCode.badPackage,
        error instanceof PackageError ? error.message : String(error),
      );
      continue;
    }
    const { tour, manifest } = read;
    const before = problems.length;
    const first = seen.get(tour.id);
    if (first !== undefined) problem(CatalogProblemCode.duplicateId, `same tour id as ${first}`);
    if ((tour.author.name ?? '').trim() === '') problem(CatalogProblemCode.noAuthor, tour.name);
    if (manifest.license !== DefaultLicense.id)
      problem(CatalogProblemCode.license, manifest.license);
    if (options.knows !== undefined) {
      const known = options.knows;
      for (const ident of new Set(tour.stops.map((stop) => stop.ident))) {
        if (!known(ident)) problem(CatalogProblemCode.unknownAirport, ident);
      }
    }
    if (problems.length > before) continue;
    seen.set(tour.id, file.path);
    entries.push(catalogEntry(tour, file, manifest.license));
  }
  return {
    index: {
      format: CatalogFormat.name,
      formatVersion: CatalogFormat.version,
      name: options.name,
      generatedAt: options.now.toISOString(),
      tours: entries,
    },
    problems,
  };
}

/** Where a package is, from the index's own address: "tours/a.xtour" beside it. */
export function packageUrl(indexUrl: string, entry: Pick<CatalogEntry, 'package'>): string {
  return new URL(entry.package.path, indexUrl).toString();
}
