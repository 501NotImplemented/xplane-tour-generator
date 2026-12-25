// Archives written here with fflate; RAR and 7z only by their program's words.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  ArchiveToolKind,
  findArchiveTools,
  parseNames,
  tarPattern,
} from '../archive/archive-tools';
import { ArchiveProblem, Zip } from '../archive/archive.constants';
import { readArchive } from '../archive/archive';
import { PlatformKind } from '../platform';

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'xtour-archive-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

const file = (name: string, content: Uint8Array): string => {
  const at = path.join(directory, name);
  writeFileSync(at, content);
  return at;
};
const all = (names: readonly string[]) => names;

describe('readArchive', () => {
  it('reads only the files asked for, stored or deflated', async () => {
    const zip = file(
      'pack.zip',
      zipSync({
        'Pack/deflated.txt': strToU8('a'.repeat(5000)),
        'Pack/stored.txt': [strToU8('plain'), { level: 0 }],
        'Pack/other.txt': strToU8('no'),
      }),
    );
    const { names, files } = await readArchive(zip, [], (found) =>
      found.filter((name) => !name.includes('other')),
    );
    expect(names).toHaveLength(3);
    expect(files.get('Pack/deflated.txt')?.toString()).toBe('a'.repeat(5000));
    expect(files.get('Pack/stored.txt')?.toString()).toBe('plain');
    expect(files.has('Pack/other.txt')).toBe(false);
  });

  it('says that an archive is cut short, or is no archive', async () => {
    const whole = zipSync({ 'a.txt': strToU8('text '.repeat(100)) });
    const cut = file('cut.zip', whole.subarray(0, whole.length / 2));
    const text = file('text.zip', strToU8('this is a web page, not a ZIP file at all'));
    for (const broken of [cut, text]) {
      await expect(readArchive(broken, [], all)).rejects.toMatchObject({
        problem: ArchiveProblem.broken,
      });
    }
  });

  it('says that an archive has a password', async () => {
    const zip = Buffer.from(zipSync({ 'a.txt': strToU8('secret') }));
    const signature = Buffer.alloc(4);
    signature.writeUInt32LE(Zip.directorySignature);
    const entry = zip.indexOf(signature);
    zip.writeUInt16LE(Zip.encryptedFlag, entry + Zip.directoryFlags);
    await expect(readArchive(file('locked.zip', zip), [], all)).rejects.toMatchObject({
      problem: ArchiveProblem.encrypted,
    });
  });

  it('says when no program here reads the format', async () => {
    await expect(readArchive(file('pack.rar', strToU8('Rar!')), [], all)).rejects.toMatchObject({
      problem: ArchiveProblem.noTool,
    });
  });
});

describe('the programs for RAR and 7z', () => {
  it('finds WinRAR and the tar of Windows, not the one on the PATH', () => {
    const present = new Set([
      'C:\\Program Files\\WinRAR\\UnRAR.exe',
      'C:\\Windows\\System32\\tar.exe',
      'C:\\Git\\usr\\bin\\tar.exe',
    ]);
    const env = {
      ProgramFiles: 'C:\\Program Files',
      SystemRoot: 'C:\\Windows',
      PATH: 'C:\\Git\\usr\\bin',
    };
    expect(findArchiveTools(PlatformKind.windows, env, (at) => present.has(at))).toEqual([
      { kind: ArchiveToolKind.unrar, command: 'C:\\Program Files\\WinRAR\\UnRAR.exe' },
      { kind: ArchiveToolKind.tar, command: 'C:\\Windows\\System32\\tar.exe' },
    ]);
  });

  it('reads their lists of names', () => {
    expect(
      parseNames(ArchiveToolKind.unrar, Buffer.from('Pack\\a.txt\r\nPack\\b.txt\r\n')),
    ).toEqual(['Pack/a.txt', 'Pack/b.txt']);
    expect(
      parseNames(ArchiveToolKind.sevenZip, Buffer.from('Path = Pack/a.txt\nSize = 5\n\n')),
    ).toEqual(['Pack/a.txt']);
  });

  it('gives tar a name as itself, not as a pattern', () => {
    expect(tarPattern('KXYZ [v2]/Łódź*.dat')).toBe('KXYZ \\[v2\\]/*d*\\*.dat');
  });
});
