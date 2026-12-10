import { TourLimit } from '@xtour/core';

/** Names and limits of `.xtour` packages (plan, section 13). */

export const PackageLimit = {
  /** Plan, section 13: "for example 20 MB". */
  maxPackageBytes: 20 * 1024 * 1024,
  maxUnpackedBytes: 50 * 1024 * 1024,
  maxFileBytes: 10 * 1024 * 1024,
  /**
   * Two plan files per leg (Little Navmap and FMS), with room for the
   * tour, manifest, licence and media: a long tour must still fit; the
   * unpacked size above is what guards against a zip bomb.
   */
  maxFiles: TourLimit.maxStops * 2 + 200,
} as const;

export const PackageFile = {
  tour: 'tour.json',
  manifest: 'manifest.json',
  license: 'LICENSE',
  plansFolder: 'plans',
} as const;

export const PackageFormat = {
  name: 'xtour',
  manifestVersion: 1,
  /** Deflate level: the smallest files. */
  compression: 9,
} as const;

/** A whole grand tour in one package (grand-tour-package.ts). */
export const GrandPackageFormat = {
  name: 'xtour-grand-tour',
  manifestVersion: 1,
} as const;

export const GrandPackageFile = {
  grandTour: 'grand-tour.json',
  stagesFolder: 'stages',
} as const;

/** One part's package is small; a grand tour may have hundreds of parts. */
export const GrandPackageLimit = {
  maxPackageBytes: 50 * 1024 * 1024,
  maxUnpackedBytes: 60 * 1024 * 1024,
  /** Parts, the grand tour, the manifest and the license. */
  maxFiles: 1100,
} as const;

/** Bounds of manifest values: guards against nonsense. */
export const ManifestBound = {
  text: 200,
  word: 40,
  code: 20,
  list: 50,
  countries: 250,
} as const;

export const DefaultLicense = {
  id: 'CC-BY-4.0',
  text:
    'This tour is licensed under the Creative Commons Attribution 4.0 ' +
    'International License: https://creativecommons.org/licenses/by/4.0/\n',
} as const;
