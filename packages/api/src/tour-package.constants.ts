/** Names and limits of `.xtour` packages (plan, section 13). */

export const PackageLimit = {
  /** Plan, section 13: "for example 20 MB". */
  maxPackageBytes: 20 * 1024 * 1024,
  maxUnpackedBytes: 50 * 1024 * 1024,
  maxFileBytes: 10 * 1024 * 1024,
  maxFiles: 200,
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
