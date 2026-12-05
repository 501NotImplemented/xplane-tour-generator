/**
 * `xtg catalog <folder> [--name <name>] [--check]`: builds the index of a
 * catalog repository from its packages (plan, section 13, "Community
 * catalog"). Every `.xtour` file under `<folder>/tours` goes into
 * `<folder>/index.json`; a package with a problem is named and left out,
 * and the command fails. With `--check` nothing is written: the command
 * fails when the committed index is not the one the packages give (CI).
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { CatalogFormat, buildCatalogIndex, type CatalogIndex } from '@xtour/api';

const DefaultName = 'X-Plane tours';
const JsonIndent = 2;

export interface CatalogCommandOptions {
  readonly folder: string;
  readonly name?: string;
  readonly check: boolean;
  readonly now: Date;
  readonly write: (text: string) => void;
}

/** Reads `--name` and `--check` after the folder. */
export function parseCatalogArguments(
  args: readonly string[],
): Pick<CatalogCommandOptions, 'folder' | 'name' | 'check'> | undefined {
  const [folder, ...rest] = args;
  if (folder === undefined || folder.startsWith('--')) return undefined;
  let name: string | undefined;
  let check = false;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--check') check = true;
    else if (arg === '--name' && rest[index + 1] !== undefined) {
      index += 1;
      name = rest[index];
    } else return undefined;
  }
  return { folder, check, ...(name === undefined ? {} : { name }) };
}

async function packageFiles(folder: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (relative: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(path.join(folder, relative), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const inside = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(inside);
      else if (entry.name.endsWith('.xtour')) found.push(inside);
    }
  };
  await walk(CatalogFormat.toursFolder);
  return found.sort();
}

/** The index without the time it was made: what `--check` compares. */
const comparable = (index: CatalogIndex) => JSON.stringify({ ...index, generatedAt: '' });

/** Runs the command; the exit code. */
export async function runCatalogCommand(options: CatalogCommandOptions): Promise<number> {
  const indexFile = path.join(options.folder, CatalogFormat.indexFile);
  let previous: CatalogIndex | undefined;
  try {
    previous = JSON.parse(await readFile(indexFile, 'utf8')) as CatalogIndex;
  } catch {
    previous = undefined;
  }
  const files = await Promise.all(
    (await packageFiles(options.folder)).map(async (relative) => ({
      path: relative,
      bytes: new Uint8Array(await readFile(path.join(options.folder, relative))),
    })),
  );
  const { index, problems } = buildCatalogIndex(files, {
    name: options.name ?? previous?.name ?? DefaultName,
    now: options.now,
  });
  for (const problem of problems) {
    options.write(`${problem.path}: ${problem.code}: ${problem.detail}\n`);
  }
  options.write(`${index.tours.length} tours, ${problems.length} problems\n`);
  if (options.check) {
    const same = previous !== undefined && comparable(previous) === comparable(index);
    if (!same) options.write(`${CatalogFormat.indexFile} is not the one the packages give.\n`);
    return problems.length === 0 && same ? 0 : 1;
  }
  await writeFile(indexFile, `${JSON.stringify(index, null, JsonIndent)}\n`, 'utf8');
  return problems.length === 0 ? 0 : 1;
}
