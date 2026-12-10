/**
 * A folder of plans read by the page: picked with the browser's folder
 * dialog (each File knows its path below the folder) or dropped on the
 * window (walked through its entries). Plans and descriptions are read;
 * any other file is kept by name only, to say it was skipped.
 */
import { PlanFileExtensions, PlanFileMaxBytes, planFileText } from '@xtour/core';
import type { FolderFileBody } from './api-client';

const DescriptionName = /^(readme|description|опис)(\.txt|\.md)?$|\.md$/i;
/** Files read from one folder, as the server reads at most. */
export const MaxFolderFiles = 2000;

const readable = (name: string, size: number): boolean =>
  size <= PlanFileMaxBytes &&
  (PlanFileExtensions.some((extension) => name.toLowerCase().endsWith(extension)) ||
    DescriptionName.test(name));

async function body(file: File, path: string): Promise<FolderFileBody> {
  return {
    path,
    text: readable(file.name, file.size)
      ? planFileText(new Uint8Array(await file.arrayBuffer()))
      : '',
    modifiedMs: file.lastModified,
  };
}

/** The files of `<input webkitdirectory>`: the folder's name, and its files below it. */
export async function folderOfFileList(
  files: readonly File[],
): Promise<{ name: string; files: FolderFileBody[] }> {
  const first = files[0]?.webkitRelativePath ?? '';
  const name = first.split('/')[0] ?? '';
  const read = await Promise.all(
    files.slice(0, MaxFolderFiles).map((file) => {
      const relative = file.webkitRelativePath || file.name;
      return body(file, relative.slice(relative.indexOf('/') + 1));
    }),
  );
  return { name, files: read };
}

const entriesOf = (reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> =>
  new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    // A reader hands its entries over in batches, until an empty one.
    const next = (): void =>
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });

const fileOf = (entry: FileSystemFileEntry): Promise<File> =>
  new Promise((resolve, reject) => entry.file(resolve, reject));

/** A folder dropped on the page; undefined when what was dropped is not one folder. */
export async function folderOfDrop(
  items: DataTransferItemList,
): Promise<{ name: string; files: FolderFileBody[] } | undefined> {
  const entry = items[0]?.webkitGetAsEntry();
  if (entry === null || entry === undefined || !entry.isDirectory) return undefined;
  const files: FolderFileBody[] = [];
  const walk = async (directory: FileSystemDirectoryEntry, below: string): Promise<void> => {
    for (const child of await entriesOf(directory.createReader())) {
      if (files.length >= MaxFolderFiles) return;
      const path = below === '' ? child.name : `${below}/${child.name}`;
      if (child.isDirectory) await walk(child as FileSystemDirectoryEntry, path);
      else if (child.isFile)
        files.push(await body(await fileOf(child as FileSystemFileEntry), path));
    }
  };
  await walk(entry as FileSystemDirectoryEntry, '');
  return { name: entry.name, files };
}
