/** The ZIP file layout (APPNOTE 6.3.10) and the limits archives are read with. */

export const ArchiveProblem = {
  /** The archive asks for a password. */
  encrypted: 'encrypted',
  /** Damaged, cut short, or not an archive at all. */
  broken: 'broken',
  /** No program on this computer reads the format (RAR, 7z). */
  noTool: 'no-tool',
  /** Packed in a way this reader does not know. */
  unsupported: 'unsupported',
  tooLarge: 'too-large',
  /** The program that reads it did not finish in time. */
  timeout: 'timeout',
} as const;
export type ArchiveProblem = (typeof ArchiveProblem)[keyof typeof ArchiveProblem];

export const ArchiveLimit = {
  /** One file read out of an archive: a pack's apt.dat is a few MB at most. */
  maxEntryBytes: 64 * 1024 * 1024,
  /** The list of names of one archive. */
  maxListBytes: 64 * 1024 * 1024,
  maxDirectoryBytes: 256 * 1024 * 1024,
  /** One run of UnRAR, 7-Zip or tar: a solid 7z is unpacked from its start. */
  toolTimeoutMs: 180_000,
} as const;

export const Zip = {
  endSignature: 0x06054b50,
  endBytes: 22,
  endEntries: 10,
  endDirectorySize: 12,
  endDirectoryOffset: 16,
  maxComment: 0xffff,
  locator64Signature: 0x07064b50,
  locator64Bytes: 20,
  locator64End: 8,
  end64Signature: 0x06064b50,
  end64Bytes: 56,
  end64DirectorySize: 40,
  end64DirectoryOffset: 48,
  directorySignature: 0x02014b50,
  directoryBytes: 46,
  directoryFlags: 8,
  directoryMethod: 10,
  directoryPackedSize: 20,
  directorySize: 24,
  directoryNameLength: 28,
  directoryExtraLength: 30,
  directoryCommentLength: 32,
  directoryHeaderOffset: 42,
  localSignature: 0x04034b50,
  localBytes: 30,
  localNameLength: 26,
  localExtraLength: 28,
  extraHeaderBytes: 4,
  extraSizeOffset: 2,
  extra64Id: 0x0001,
  extra64Bytes: 8,
  /** The value that says "look in the ZIP64 field". */
  in64: 0xffffffff,
  encryptedFlag: 0x1,
  stored: 0,
  deflated: 8,
} as const;

/** Exit codes of UnRAR. */
export const UnrarExit = { ok: 0, warning: 1, badPassword: 11 } as const;
