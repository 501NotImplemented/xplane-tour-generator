/** Limits of reading community catalogs (catalog-client.ts). */

export const CatalogLimit = {
  /** An index larger than this is not a catalog index. */
  maxIndexBytes: 5 * 1024 * 1024,
  /** An index is asked for again after this long, or when the user says so. */
  refreshMs: 6 * 60 * 60 * 1000,
  requestTimeoutMs: 60_000,
  /** Characters of a catalog file name taken from the hash of its address. */
  cacheNameLength: 16,
} as const;
