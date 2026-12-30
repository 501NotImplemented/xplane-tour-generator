/**
 * RAR and 7z archives, read by a program already on the computer: UnRAR
 * (WinRAR brings it), 7-Zip, or the `tar` of Windows 10 and macOS, which is
 * bsdtar. The program prints the names, then the files asked for, to its
 * output: nothing is unpacked to the disk.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PlatformKind } from '../platform';
import { ArchiveError } from './archive-error';
import { ArchiveLimit, ArchiveProblem, UnrarExit } from './archive.constants';
import { decodeName } from './zip-reader';

export const ArchiveToolKind = { unrar: 'unrar', sevenZip: '7z', tar: 'tar' } as const;
export type ArchiveToolKind = (typeof ArchiveToolKind)[keyof typeof ArchiveToolKind];

export interface ArchiveTool {
  readonly kind: ArchiveToolKind;
  readonly command: string;
}

/** The programs that read RAR and 7z here, best first. `exists` is injected for tests. */
export function findArchiveTools(
  platform: PlatformKind,
  env: Readonly<Record<string, string | undefined>>,
  exists: (file: string) => boolean,
): ArchiveTool[] {
  const windows = platform === PlatformKind.windows;
  const paths = windows ? path.win32 : path.posix;
  const extension = windows ? '.exe' : '';
  const search = (env['PATH'] ?? env['Path'] ?? '').split(paths.delimiter).filter(Boolean);
  const programs = [env['ProgramFiles'], env['ProgramFiles(x86)']].filter(
    (folder): folder is string => folder !== undefined,
  );
  const first = (folders: readonly string[], names: readonly string[]): string | undefined =>
    folders
      .flatMap((folder) => names.map((name) => paths.join(folder, name + extension)))
      .find(exists);
  const tools: ArchiveTool[] = [];
  const add = (kind: ArchiveToolKind, command: string | undefined): void => {
    if (command !== undefined) tools.push({ kind, command });
  };
  const inPrograms = (name: string): string[] =>
    windows ? programs.map((folder) => paths.join(folder, name)) : [];
  add(ArchiveToolKind.unrar, first([...inPrograms('WinRAR'), ...search], ['UnRAR', 'unrar']));
  add(ArchiveToolKind.sevenZip, first([...inPrograms('7-Zip'), ...search], ['7z', '7zz']));
  if (windows) {
    // Not the PATH's tar: Git brings GNU tar, which reads neither format.
    const root = env['SystemRoot'] ?? env['windir'];
    if (root !== undefined) {
      add(ArchiveToolKind.tar, first([paths.join(root, 'System32')], ['tar']));
    }
  } else {
    add(
      ArchiveToolKind.tar,
      first(search, platform === PlatformKind.macos ? ['bsdtar', 'tar'] : ['bsdtar']),
    );
  }
  return tools;
}

interface ToolOutput {
  readonly code: number | null;
  readonly output: Buffer;
  readonly errors: string;
}

function runTool(
  command: string,
  args: readonly string[],
  maxBytes: number,
  timeoutMs: number,
): Promise<ToolOutput> {
  return new Promise((resolve, reject) => {
    // No input: a program that asks for a password or a volume gets none and ends.
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const chunks: Buffer[] = [];
    const errors: Buffer[] = [];
    let bytes = 0;
    let failure: ArchiveError | undefined;
    const stop = (problem: ArchiveProblem, message: string): void => {
      failure ??= new ArchiveError(problem, message);
      child.kill();
    };
    const timer = setTimeout(
      () => stop(ArchiveProblem.timeout, 'Reading the archive took too long.'),
      timeoutMs,
    );
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxBytes) stop(ArchiveProblem.tooLarge, 'The archive holds too much to read.');
      else chunks.push(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (failure !== undefined) reject(failure);
      else {
        resolve({
          code,
          output: Buffer.concat(chunks),
          errors: Buffer.concat(errors).toString('utf8'),
        });
      }
    });
  });
}

/** bsdtar takes patterns, and its own alphabet for names: anything else becomes `*`. */
export function tarPattern(name: string): string {
  return name.replace(/[[\]*?\\]/g, '\\$&').replace(/[^\x20-\x7e]+/g, '*');
}

const PasswordWords = /password|encrypt|passphrase/i;
/** The line 7-Zip's technical listing gives each entry's name in. */
const SevenZipName = /^Path = (.+)$/;

const listArgs: Readonly<Record<ArchiveToolKind, (file: string) => string[]>> = {
  unrar: (file) => ['lb', '-p-', '-scfr', '--', file],
  '7z': (file) => ['l', '-slt', '-ba', '-p-', '-sccUTF-8', '--', file],
  tar: (file) => ['-tf', file],
};
const readArgs: Readonly<Record<ArchiveToolKind, (file: string, name: string) => string[]>> = {
  unrar: (file, name) => ['p', '-inul', '-p-', '--', file, name],
  '7z': (file, name) => ['x', '-so', '-spd', '-p-', '-sccUTF-8', '--', file, name],
  // q: stops at the file. Otherwise tar unpacks the whole archive after it (minutes for a big 7z).
  tar: (file, name) => ['-xOqf', file, '--', tarPattern(name)],
};

export function parseNames(kind: ArchiveToolKind, output: Buffer): string[] {
  const lines = decodeName(output)
    .split(/\r?\n/)
    .filter((line) => line !== '');
  if (kind !== ArchiveToolKind.sevenZip) return lines;
  return lines.flatMap((line) => SevenZipName.exec(line)?.[1] ?? []);
}

function check(tool: ArchiveTool, result: ToolOutput): void {
  if (result.code === 0) return;
  if (tool.kind === ArchiveToolKind.unrar) {
    if (result.code === UnrarExit.badPassword) {
      throw new ArchiveError(ArchiveProblem.encrypted, 'The archive needs a password.');
    }
    if (result.code === UnrarExit.warning && result.output.length > 0) return;
  }
  if (PasswordWords.test(result.errors)) {
    throw new ArchiveError(ArchiveProblem.encrypted, 'The archive needs a password.');
  }
  throw new ArchiveError(ArchiveProblem.broken, 'The archive is damaged or incomplete.');
}

/** Like `readZip`, through one of the programs. */
export async function readWithTool(
  tool: ArchiveTool,
  file: string,
  wanted: (names: readonly string[]) => readonly string[],
  timeoutMs: number = ArchiveLimit.toolTimeoutMs,
): Promise<{ readonly names: readonly string[]; readonly files: ReadonlyMap<string, Buffer> }> {
  const listed = await runTool(
    tool.command,
    listArgs[tool.kind](file),
    ArchiveLimit.maxListBytes,
    timeoutMs,
  );
  check(tool, listed);
  const names = parseNames(tool.kind, listed.output);
  const files = new Map<string, Buffer>();
  for (const name of wanted(names)) {
    const native = tool.kind === ArchiveToolKind.tar ? name : name.replaceAll('/', path.sep);
    const result = await runTool(
      tool.command,
      readArgs[tool.kind](file, native),
      ArchiveLimit.maxEntryBytes,
      timeoutMs,
    );
    check(tool, result);
    files.set(name, result.output);
  }
  return { names, files };
}
