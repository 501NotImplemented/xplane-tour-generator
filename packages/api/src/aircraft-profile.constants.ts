/** Limits and layouts of the aircraft profile library. */

export const FolderLimit = {
  /** A performance file is a few kilobytes; larger is not one. */
  maxFileBytes: 1024 * 1024,
} as const;

/** A name-based (version 5) UUID's layout. */
export const Uuid = {
  versionAt: 12,
  variantAt: 16,
  hexBase: 16,
  variantBits: 0x3,
  variantMark: 0x8,
  groups: [8, 4, 4, 4, 12],
} as const;
