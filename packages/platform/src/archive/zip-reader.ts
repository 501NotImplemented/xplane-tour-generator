/**
 * Reads single files out of a ZIP without unpacking the rest: scenery
 * packs are gigabytes, and only a few kilobytes of each are wanted. The
 * directory at the end of the file says where every entry starts, so a
 * read touches just that directory and the entries asked for. ZIP64
 * (archives and entries over 4 GB) is understood.
 */
import { open, type FileHandle } from 'node:fs/promises';
import { promisify } from 'node:util';
import { inflateRaw } from 'node:zlib';
import { ArchiveError } from './archive-error';
import { ArchiveLimit, ArchiveProblem, Zip } from './archive.constants';

const inflate = promisify(inflateRaw);

interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly encrypted: boolean;
  readonly packedBytes: number;
  readonly bytes: number;
  readonly headerOffset: number;
}

const broken = (message: string): ArchiveError => new ArchiveError(ArchiveProblem.broken, message);

/** Names are UTF-8 today; older archives used a local alphabet, which nothing names. */
export function decodeName(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replaceAll('\\', '/');
  } catch {
    return bytes.toString('latin1').replaceAll('\\', '/');
  }
}

async function readAt(file: FileHandle, offset: number, length: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, offset);
  if (bytesRead < length) throw broken('The archive ends too early.');
  return buffer;
}

async function directoryPlace(
  file: FileHandle,
  size: number,
): Promise<{ offset: number; bytes: number }> {
  const tailBytes = Math.min(size, Zip.endBytes + Zip.maxComment);
  const tail = await readAt(file, size - tailBytes, tailBytes);
  for (let at = tail.length - Zip.endBytes; at >= 0; at -= 1) {
    if (tail.readUInt32LE(at) !== Zip.endSignature) continue;
    const place = {
      bytes: tail.readUInt32LE(at + Zip.endDirectorySize),
      offset: tail.readUInt32LE(at + Zip.endDirectoryOffset),
    };
    const locatorAt = size - tailBytes + at - Zip.locator64Bytes;
    if (locatorAt >= 0) {
      const locator = await readAt(file, locatorAt, Zip.locator64Bytes);
      if (locator.readUInt32LE(0) === Zip.locator64Signature) {
        const end = await readAt(
          file,
          Number(locator.readBigUInt64LE(Zip.locator64End)),
          Zip.end64Bytes,
        );
        if (end.readUInt32LE(0) !== Zip.end64Signature) {
          throw broken('The ZIP64 directory record is damaged.');
        }
        return {
          bytes: Number(end.readBigUInt64LE(Zip.end64DirectorySize)),
          offset: Number(end.readBigUInt64LE(Zip.end64DirectoryOffset)),
        };
      }
    }
    return place;
  }
  throw broken('No ZIP directory: the file is cut short or is not a ZIP.');
}

/** The sizes and the place that did not fit into 32 bits, in this order. */
function zip64Values(extra: Buffer): number[] {
  let at = 0;
  while (at + Zip.extraHeaderBytes <= extra.length) {
    const id = extra.readUInt16LE(at);
    const length = extra.readUInt16LE(at + Zip.extraSizeOffset);
    const from = at + Zip.extraHeaderBytes;
    if (id === Zip.extra64Id) {
      const values: number[] = [];
      const until = Math.min(from + length, extra.length);
      for (let value = from; value + Zip.extra64Bytes <= until; value += Zip.extra64Bytes) {
        values.push(Number(extra.readBigUInt64LE(value)));
      }
      return values;
    }
    at = from + length;
  }
  return [];
}

function parseDirectory(directory: Buffer): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let at = 0;
  while (at + Zip.directoryBytes <= directory.length) {
    if (directory.readUInt32LE(at) !== Zip.directorySignature) break;
    const nameFrom = at + Zip.directoryBytes;
    const extraFrom = nameFrom + directory.readUInt16LE(at + Zip.directoryNameLength);
    const extraTo = extraFrom + directory.readUInt16LE(at + Zip.directoryExtraLength);
    const large = zip64Values(directory.subarray(extraFrom, extraTo));
    const value = (offset: number): number => {
      const short = directory.readUInt32LE(at + offset);
      return short === Zip.in64 ? (large.shift() ?? short) : short;
    };
    // The order of the ZIP64 values: size, packed size, place.
    const bytes = value(Zip.directorySize);
    const packedBytes = value(Zip.directoryPackedSize);
    const headerOffset = value(Zip.directoryHeaderOffset);
    entries.push({
      name: decodeName(directory.subarray(nameFrom, extraFrom)),
      method: directory.readUInt16LE(at + Zip.directoryMethod),
      encrypted: (directory.readUInt16LE(at + Zip.directoryFlags) & Zip.encryptedFlag) !== 0,
      packedBytes,
      bytes,
      headerOffset,
    });
    at = extraTo + directory.readUInt16LE(at + Zip.directoryCommentLength);
  }
  return entries;
}

async function readEntry(file: FileHandle, entry: ZipEntry): Promise<Buffer> {
  if (entry.encrypted) {
    throw new ArchiveError(ArchiveProblem.encrypted, 'The archive needs a password.');
  }
  if (entry.bytes > ArchiveLimit.maxEntryBytes || entry.packedBytes > ArchiveLimit.maxEntryBytes) {
    throw new ArchiveError(ArchiveProblem.tooLarge, `${entry.name} is too large.`);
  }
  if (entry.method !== Zip.stored && entry.method !== Zip.deflated) {
    throw new ArchiveError(
      ArchiveProblem.unsupported,
      `${entry.name} is packed with method ${entry.method}.`,
    );
  }
  const local = await readAt(file, entry.headerOffset, Zip.localBytes);
  if (local.readUInt32LE(0) !== Zip.localSignature) throw broken(`${entry.name} is damaged.`);
  const from =
    entry.headerOffset +
    Zip.localBytes +
    local.readUInt16LE(Zip.localNameLength) +
    local.readUInt16LE(Zip.localExtraLength);
  const packed = await readAt(file, from, entry.packedBytes);
  if (entry.method === Zip.stored) return packed;
  try {
    return await inflate(packed, { maxOutputLength: ArchiveLimit.maxEntryBytes });
  } catch {
    throw broken(`${entry.name} is damaged.`);
  }
}

/** The names in a ZIP, and the contents of the entries `wanted` chooses from them. */
export async function readZip(
  path: string,
  wanted: (names: readonly string[]) => readonly string[],
): Promise<{ readonly names: readonly string[]; readonly files: ReadonlyMap<string, Buffer> }> {
  const file = await open(path, 'r');
  try {
    const { size } = await file.stat();
    if (size < Zip.endBytes) throw broken('The file is too short to be a ZIP.');
    const place = await directoryPlace(file, size);
    if (place.bytes > ArchiveLimit.maxDirectoryBytes) {
      throw new ArchiveError(ArchiveProblem.tooLarge, 'The archive has too many files.');
    }
    if (place.offset + place.bytes > size) throw broken('The ZIP directory is damaged.');
    const entries = parseDirectory(await readAt(file, place.offset, place.bytes));
    if (entries.length === 0 && place.bytes > 0) throw broken('The ZIP directory is damaged.');
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    const names = entries.map((entry) => entry.name);
    const files = new Map<string, Buffer>();
    for (const name of wanted(names)) {
      const entry = byName.get(name);
      if (entry !== undefined) files.set(name, await readEntry(file, entry));
    }
    return { names, files };
  } finally {
    await file.close();
  }
}
