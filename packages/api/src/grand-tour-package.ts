/**
 * A whole grand tour in one `.xtour` package (plan, section 3.10,
 * "Packaging and sharing"): a zip with `grand-tour.json` (the area, the
 * filter, the ordered parts), a `manifest.json` with the checksum of every
 * file, a license, and each part as an ordinary tour package,
 * `stages/001.xtour`, stored as it is (packages are zips already).
 *
 * Reading trusts nothing: the same limits and path checks as a tour
 * package, every checksum, the grand tour schema, and every part through
 * `readPackage`; the parts must be the tours the grand tour names.
 */
import { createHash } from 'node:crypto';
import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from 'fflate';
import { Application, GrandTourLimit, type GrandTour } from '@xtour/core';
import { z } from 'zod';
import { GrandTourSchema } from './grand-tour-library';
import {
  DefaultLicense,
  GrandPackageFile,
  GrandPackageFormat,
  GrandPackageLimit,
  ManifestBound,
  PackageFile,
} from './tour-package.constants';
import { PackageError, PackageErrorCode, readPackage, type ReadPackage } from './tour-package';

// eslint-disable-next-line no-control-regex -- control characters are what it looks for
const UnsafePath = /(^|\/)\.\.(\/|$)|^\/|\\|^[A-Za-z]:|[\u0000-\u001F]/;
const AllowedFiles: readonly RegExp[] = [
  /^grand-tour\.json$/,
  /^manifest\.json$/,
  /^LICENSE(\.(txt|md))?$/,
  /^stages\/\d{3,4}\.xtour$/,
];
const Sha256 = /^[0-9a-f]{64}$/;
const JsonIndent = 2;
const StageDigits = 3;
/** An ICAO code or a local code, as OurAirports gives them. */
const MaxIdentLength = 12;

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export const GrandPackageManifest = z.object({
  format: z.literal(GrandPackageFormat.name),
  manifestVersion: z.literal(GrandPackageFormat.manifestVersion),
  id: z.uuid(),
  name: z.string().max(ManifestBound.text),
  license: z.string().max(ManifestBound.text),
  minAppVersion: z.string().max(ManifestBound.code),
  createdAt: z.iso.datetime({ offset: true }),
  countries: z.array(z.string().max(ManifestBound.code)).max(GrandTourLimit.maxCountries),
  aircraftClass: z.string().max(ManifestBound.word),
  stages: z.number().int().nonnegative(),
  files: z.record(z.string().max(ManifestBound.text), z.string().regex(Sha256)),
});
export type GrandPackageManifest = z.output<typeof GrandPackageManifest>;

/** A part's name in the package: `stages/001.xtour`. */
export const stagePackageName = (number: number): string =>
  `${GrandPackageFile.stagesFolder}/${String(number).padStart(StageDigits, '0')}.xtour`;

/** The package of a grand tour; `stages` are the parts' tour packages, by part number. */
export function writeGrandTourPackage(
  grandTour: GrandTour,
  stages: ReadonlyMap<number, Uint8Array>,
  now: Date,
): Uint8Array {
  const files: Record<string, Uint8Array> = {
    [GrandPackageFile.grandTour]: strToU8(`${JSON.stringify(grandTour, null, JsonIndent)}\n`),
    [PackageFile.license]: strToU8(DefaultLicense.text),
  };
  for (const [number, bytes] of stages) files[stagePackageName(number)] = bytes;
  const manifest: GrandPackageManifest = {
    format: GrandPackageFormat.name,
    manifestVersion: GrandPackageFormat.manifestVersion,
    id: grandTour.id,
    name: grandTour.name,
    license: DefaultLicense.id,
    minAppVersion: Application.version,
    createdAt: now.toISOString(),
    countries: [...grandTour.request.countries],
    aircraftClass: grandTour.request.aircraftClass,
    stages: stages.size,
    files: Object.fromEntries(
      Object.entries(files)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, bytes]) => [name, sha256(bytes)]),
    ),
  };
  files[PackageFile.manifest] = strToU8(`${JSON.stringify(manifest, null, JsonIndent)}\n`);
  // The parts are zips already: stored, not compressed again.
  return zipSync(files, { level: 0, mtime: new Date(grandTour.updatedAt) });
}

export interface ReadGrandTourPackage {
  readonly grandTour: GrandTour;
  readonly manifest: GrandPackageManifest;
  /** Each part's package bytes and what `readPackage` made of them, in part order. */
  readonly stages: readonly {
    readonly number: number;
    readonly bytes: Uint8Array;
    readonly read: ReadPackage;
  }[];
}

/** The names in a zip, without unpacking anything; undefined when it is not a zip. */
function zipNames(bytes: Uint8Array): string[] | undefined {
  const names: string[] = [];
  try {
    unzipSync(bytes, {
      filter: (file) => {
        names.push(file.name);
        return false;
      },
    });
  } catch {
    return undefined;
  }
  return names;
}

/** True for a whole grand tour's package, false for a tour's (or not a zip). */
export function isGrandTourPackage(bytes: Uint8Array): boolean {
  return zipNames(bytes)?.includes(GrandPackageFile.grandTour) ?? false;
}

/** Unpacks and checks a grand tour package. Throws PackageError. */
export function readGrandTourPackage(bytes: Uint8Array): ReadGrandTourPackage {
  if (bytes.byteLength > GrandPackageLimit.maxPackageBytes) {
    throw new PackageError(PackageErrorCode.tooLarge, 'The package is larger than 50 MB.');
  }
  let count = 0;
  let unpacked = 0;
  let files: Unzipped;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        count += 1;
        unpacked += file.originalSize;
        if (count > GrandPackageLimit.maxFiles || unpacked > GrandPackageLimit.maxUnpackedBytes) {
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

  for (const name of Object.keys(files)) {
    if (UnsafePath.test(name)) {
      throw new PackageError(PackageErrorCode.unsafePath, `Unsafe path in the package: ${name}`);
    }
    if (!AllowedFiles.some((pattern) => pattern.test(name))) {
      throw new PackageError(
        PackageErrorCode.forbiddenFile,
        `A grand tour package carries its parts only; ${name} is not allowed.`,
      );
    }
  }

  const manifestBytes = files[PackageFile.manifest];
  const grandBytes = files[GrandPackageFile.grandTour];
  if (manifestBytes === undefined || grandBytes === undefined) {
    throw new PackageError(
      PackageErrorCode.missingFile,
      'A grand tour package needs grand-tour.json and manifest.json.',
    );
  }
  const manifest = GrandPackageManifest.safeParse(parseJson(manifestBytes));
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
  for (const name of Object.keys(files)) {
    if (name !== PackageFile.manifest && manifest.data.files[name] === undefined) {
      throw new PackageError(PackageErrorCode.checksum, `${name} has no checksum in the manifest.`);
    }
  }
  const parsed = GrandTourSchema.safeParse(parseJson(grandBytes));
  if (!parsed.success) {
    throw new PackageError(PackageErrorCode.badTour, `grand-tour.json: ${issueText(parsed.error)}`);
  }
  const grandTour = parsed.data;
  if (grandTour.id !== manifest.data.id) {
    throw new PackageError(PackageErrorCode.badManifest, 'The manifest is for another grand tour.');
  }
  const idents = [
    ...grandTour.targets,
    ...grandTour.unreachable,
    ...grandTour.stages.flatMap((stage) => stage.idents),
  ];
  if (
    grandTour.targets.length > GrandTourLimit.maxTargets ||
    idents.some((ident) => ident.length > MaxIdentLength)
  ) {
    throw new PackageError(PackageErrorCode.badTour, 'grand-tour.json: too many or bad airports.');
  }

  const stages = grandTour.stages.map((stage) => {
    const stageBytes = files[stagePackageName(stage.number)];
    if (stageBytes === undefined) {
      throw new PackageError(
        PackageErrorCode.missingFile,
        `Part ${stage.number} is missing from the package.`,
      );
    }
    const read = readPackage(stageBytes);
    if (read.tour.id !== stage.tourId) {
      throw new PackageError(
        PackageErrorCode.badManifest,
        `Part ${stage.number} is another tour than the grand tour names.`,
      );
    }
    return { number: stage.number, bytes: stageBytes, read };
  });
  return { grandTour, manifest: manifest.data, stages };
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
