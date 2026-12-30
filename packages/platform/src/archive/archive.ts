/** One way to read a few files out of an archive, whatever its format. */
import path from 'node:path';
import { ArchiveError } from './archive-error';
import { ArchiveToolKind, readWithTool, type ArchiveTool } from './archive-tools';
import { ArchiveProblem } from './archive.constants';
import { readZip } from './zip-reader';

export const ArchiveExtension = { zip: '.zip', rar: '.rar', sevenZip: '.7z' } as const;

const ToolsFor: Readonly<Record<string, readonly ArchiveToolKind[]>> = {
  [ArchiveExtension.rar]: [ArchiveToolKind.unrar, ArchiveToolKind.sevenZip, ArchiveToolKind.tar],
  [ArchiveExtension.sevenZip]: [ArchiveToolKind.sevenZip, ArchiveToolKind.tar],
};

export function isArchive(file: string): boolean {
  const extension = path.extname(file).toLowerCase();
  return Object.values<string>(ArchiveExtension).includes(extension);
}

/**
 * The names in the archive, and the contents of those `wanted` chooses.
 * Throws an ArchiveError that says why it cannot be read.
 */
export async function readArchive(
  file: string,
  tools: readonly ArchiveTool[],
  wanted: (names: readonly string[]) => readonly string[],
): Promise<{ readonly names: readonly string[]; readonly files: ReadonlyMap<string, Buffer> }> {
  const extension = path.extname(file).toLowerCase();
  if (extension === ArchiveExtension.zip) return readZip(file, wanted);
  const tool = (ToolsFor[extension] ?? [])
    .map((kind) => tools.find((found) => found.kind === kind))
    .find((found) => found !== undefined);
  if (tool === undefined) {
    throw new ArchiveError(ArchiveProblem.noTool, `No program here reads ${extension} archives.`);
  }
  return readWithTool(tool, file, wanted);
}
