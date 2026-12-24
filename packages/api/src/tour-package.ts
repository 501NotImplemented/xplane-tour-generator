/**
 * Tour packages, `.xtour` (plan, section 13, "Tour packages"): a zip
 * archive with the canonical `tour.json`, a `manifest.json` with checksums
 * of every file, a license, and an FMS plan per leg.
 *
 * Reading a package trusts nothing in it: the archive and every file are
 * size-limited; paths must be plain relative names in the known folders;
 * scripts, executables and HTML reject the whole package; other unknown
 * files are skipped with a warning; checksums must match; and `tour.json`
 * passes the tour schema, which sanitizes its text. Resolving the airports
 * against the database is the caller's step (TourApi.importTour).
 */
import { createHash } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';
import {
  Application,
  CoverExtension,
  CoverFormat,
  fileSlug,
  tourFms,
  type IcaoCodeOf,
  tourLnmpln,
  withoutTestFlight,
  type CoverMediaType,
  type Tour,
} from '@xtour/core';
import { z } from 'zod';
import { TourSchema } from './tour-schema';
import {
  DefaultLicense,
  GrandPackageFile,
  GrandPackageFormat,
  GrandPackageLimit,
  ManifestBound,
  PackageFile,
  PackageFormat,
  PackageLimit,
} from './tour-package.constants';

export {
  DefaultLicense,
  GrandPackageFile,
  GrandPackageFormat,
  GrandPackageLimit,
  PackageFile,
  PackageFormat,
  PackageLimit,
};

/** Files a package may hold, by folder and extension. */
const AllowedFiles: readonly RegExp[] = [
  /^tour\.json$/,
  /^grand-tour\.json$/,
  /^manifest\.json$/,
  /^LICENSE(\.(txt|md))?$/,
  /^briefing\/[a-z]{2}(-[A-Za-z]{2})?\.md$/,
  /^locales\/[a-z]{2}(-[A-Za-z]{2})?\.json$/,
  /^media\/[\w-]+\.(png|jpe?g|webp)$/,
  /^plans\/[\w.-]+\.(fms|lnmpln)$/,
];
/** Anything that could run or render: the package is refused. */
const ForbiddenFile =
  /\.(exe|dll|so|dylib|xpl|bat|cmd|com|ps1|sh|js|mjs|cjs|lua|py|html?|svg|jar|msi|scr|vbs)$/i;
// eslint-disable-next-line no-control-regex -- control characters are what it looks for
const UnsafePath = /(^|\/)\.\.(\/|$)|^\/|\\|^[A-Za-z]:|[\u0000-\u001F]/;
const Sha256 = /^[0-9a-f]{64}$/;
const JsonIndent = 2;

export const PackageErrorCode = {
  tooLarge: 'too-large',
  notZip: 'not-zip',
  unsafePath: 'unsafe-path',
  forbiddenFile: 'forbidden-file',
  missingFile: 'missing-file',
  badManifest: 'bad-manifest',
  checksum: 'checksum',
  badTour: 'bad-tour',
} as const;
export type PackageErrorCode = (typeof PackageErrorCode)[keyof typeof PackageErrorCode];

export class PackageError extends Error {
  constructor(
    readonly code: PackageErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PackageError';
  }
}

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export const PackageManifest = z.object({
  format: z.literal(PackageFormat.name),
  manifestVersion: z.literal(PackageFormat.manifestVersion),
  id: z.uuid(),
  slug: z.string().max(ManifestBound.text),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: z.string().max(ManifestBound.text),
  authors: z.array(z.string().max(ManifestBound.text)).max(ManifestBound.list),
  license: z.string().max(ManifestBound.text),
  languages: z.array(z.string().max(ManifestBound.code)).max(ManifestBound.list),
  minAppVersion: z.string().max(ManifestBound.code),
  createdAt: z.iso.datetime({ offset: true }),
  countries: z.array(z.string().max(ManifestBound.code)).max(ManifestBound.countries),
  aircraftClasses: z.array(z.string().max(ManifestBound.word)).max(ManifestBound.list),
  estimatedMinutes: z.number().min(0),
  tags: z.array(z.string().max(ManifestBound.word)).max(ManifestBound.list),
  generator: z
    .object({ seed: z.number().int().nonnegative(), plannedAt: z.string().max(ManifestBound.word) })
    .nullable(),
  files: z.record(z.string().max(ManifestBound.text), z.string().regex(Sha256)),
});
export type PackageManifest = z.output<typeof PackageManifest>;

export interface PackageOptions {
  readonly now: Date;
  /** Date the FMS plans take their AIRAC cycle from. */
  readonly cycleAt: Date;
  /** Airports' ICAO codes, for the FMS plans of fields without an ICAO ident. */
  readonly icaoOf?: IcaoCodeOf;
  /** The highest ground under each leg, feet, where known: the Little Navmap plans clear it. */
  readonly highestGround?: readonly (number | undefined)[];
  /** The author's cover image, packed as `media/cover.<extension>`. */
  readonly cover?: { readonly mediaType: CoverMediaType; readonly bytes: Uint8Array };
}

/** A cover's name in a package. */
export const coverPackageName = (mediaType: CoverMediaType): string =>
  `${CoverFormat.packageName}.${CoverExtension[mediaType]}`;

/** The `.xtour` archive of a tour. */
export function writePackage(tour: Tour, options: PackageOptions): Uint8Array {
  const slug = fileSlug(tour.name);
  const files: Record<string, Uint8Array> = {
    [PackageFile.tour]: strToU8(`${JSON.stringify(withoutTestFlight(tour), null, JsonIndent)}\n`),
    [PackageFile.license]: strToU8(DefaultLicense.text),
  };
  if (options.cover !== undefined) {
    files[coverPackageName(options.cover.mediaType)] = options.cover.bytes;
  }
  for (const plan of tourFms(tour, slug, options.cycleAt, options.icaoOf)) {
    files[`${PackageFile.plansFolder}/${plan.name}`] = strToU8(plan.content);
  }
  for (const plan of tourLnmpln(tour, slug, options.now, options.highestGround)) {
    files[`${PackageFile.plansFolder}/${plan.name}`] = strToU8(plan.content);
  }
  const countries = [
    ...new Set(tour.stops.map((stop) => stop.isoCountry).filter((c): c is string => c !== null)),
  ].sort();
  const manifest: PackageManifest = {
    format: PackageFormat.name,
    manifestVersion: PackageFormat.manifestVersion,
    id: tour.id,
    slug,
    version: tour.version,
    name: tour.name,
    authors: tour.author.name === null ? [] : [tour.author.name],
    license: DefaultLicense.id,
    languages: [],
    minAppVersion: Application.version,
    createdAt: options.now.toISOString(),
    countries,
    aircraftClasses: [tour.aircraft.classId],
    estimatedMinutes: tour.totals.flightMinutes,
    tags: [...tour.tags],
    generator:
      tour.generation === null
        ? null
        : { seed: tour.generation.request.seed, plannedAt: tour.generation.request.plannedAt },
    files: Object.fromEntries(
      Object.entries(files)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, bytes]) => [name, sha256(bytes)]),
    ),
  };
  files[PackageFile.manifest] = strToU8(`${JSON.stringify(manifest, null, JsonIndent)}\n`);
  // A fixed time for every entry: the same tour always gives the same bytes.
  return zipSync(files, { level: PackageFormat.compression, mtime: new Date(tour.updatedAt) });
}

export interface ReadPackage {
  readonly tour: Tour;
  readonly manifest: PackageManifest;
  /** Files left out: allowed in packages, not used by this version. */
  readonly skipped: readonly string[];
  /** Media files the manifest vouches for, by name (`media/cover.jpg`). */
  readonly media: Readonly<Record<string, Uint8Array>>;
}

/** Unpacks and checks a `.xtour` archive. Throws PackageError. */
export function readPackage(bytes: Uint8Array): ReadPackage {
  if (bytes.byteLength > PackageLimit.maxPackageBytes) {
    throw new PackageError(PackageErrorCode.tooLarge, 'The package is larger than 20 MB.');
  }
  let count = 0;
  let unpacked = 0;
  let files: Unzipped;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        count += 1;
        unpacked += file.originalSize;
        if (
          count > PackageLimit.maxFiles ||
          file.originalSize > PackageLimit.maxFileBytes ||
          unpacked > PackageLimit.maxUnpackedBytes
        ) {
          throw new PackageError(
            PackageErrorCode.tooLarge,
            'The package unpacks to too much data.',
          );
        }
        return !file.name.endsWith('/');
      },
    });
  } catch (error) {
    if (error instanceof PackageError) throw error;
    throw new PackageError(PackageErrorCode.notZip, 'The file is not a .xtour package (zip).');
  }

  const skipped: string[] = [];
  for (const name of Object.keys(files)) {
    if (UnsafePath.test(name)) {
      throw new PackageError(PackageErrorCode.unsafePath, `Unsafe path in the package: ${name}`);
    }
    if (ForbiddenFile.test(name)) {
      throw new PackageError(
        PackageErrorCode.forbiddenFile,
        `Packages carry data only; ${name} is not allowed.`,
      );
    }
    if (!AllowedFiles.some((pattern) => pattern.test(name))) skipped.push(name);
  }

  const manifestBytes = files[PackageFile.manifest];
  const tourBytes = files[PackageFile.tour];
  if (tourBytes === undefined && files[GrandPackageFile.grandTour] !== undefined) {
    throw new PackageError(
      PackageErrorCode.missingFile,
      'This is a whole grand tour: import it under Grand tour.',
    );
  }
  if (manifestBytes === undefined || tourBytes === undefined) {
    throw new PackageError(
      PackageErrorCode.missingFile,
      'A package needs tour.json and manifest.json.',
    );
  }
  const manifest = PackageManifest.safeParse(parseJson(manifestBytes));
  if (!manifest.success) {
    throw new PackageError(
      PackageErrorCode.badManifest,
      `manifest.json: ${issueText(manifest.error)}`,
    );
  }
  for (const [name, hash] of Object.entries(manifest.data.files)) {
    const file = files[name];
    if (file === undefined) {
      throw new PackageError(
        PackageErrorCode.missingFile,
        `The manifest lists ${name}; it is missing.`,
      );
    }
    if (sha256(file) !== hash) {
      throw new PackageError(PackageErrorCode.checksum, `${name} does not match its checksum.`);
    }
  }
  if (manifest.data.files[PackageFile.tour] === undefined) {
    throw new PackageError(
      PackageErrorCode.badManifest,
      'The manifest has no checksum of tour.json.',
    );
  }
  const tour = TourSchema.safeParse(parseJson(tourBytes));
  if (!tour.success) {
    throw new PackageError(PackageErrorCode.badTour, `tour.json: ${issueText(tour.error)}`);
  }
  if (tour.data.id !== manifest.data.id) {
    throw new PackageError(PackageErrorCode.badManifest, 'The manifest is for another tour.');
  }
  // Files the manifest does not cover are not trusted: left out.
  for (const name of Object.keys(files)) {
    if (name !== PackageFile.manifest && manifest.data.files[name] === undefined) {
      if (!skipped.includes(name)) skipped.push(name);
    }
  }
  const media = Object.fromEntries(
    Object.entries(files).filter(
      ([name]) => name.startsWith('media/') && manifest.data.files[name] !== undefined,
    ),
  );
  return { tour: tour.data, manifest: manifest.data, skipped: skipped.sort(), media };
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    return undefined;
  }
}

function issueText(error: z.ZodError): string {
  const issue = error.issues[0];
  if (issue === undefined) return 'invalid';
  const where = issue.path.join('.');
  return where === '' ? issue.message : `${where}: ${issue.message}`;
}
