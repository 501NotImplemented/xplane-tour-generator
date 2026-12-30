/**
 * Words and small sums for the scenery folders: kept apart from the
 * components so they can be tested without a page.
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  FolderScenery,
  SceneryFileProblem,
  type AirportDetail,
  type SceneryFolderPack,
  type SceneryFoldersStatus,
} from '@xtour/core';

export const FolderSceneryKeys: Readonly<Record<FolderScenery, CommonKey>> = {
  [FolderScenery.prefer]: CommonKey.foldersChoicePrefer,
  [FolderScenery.only]: CommonKey.foldersChoiceOnly,
  [FolderScenery.ignore]: CommonKey.foldersChoiceIgnore,
};

export const FileProblemKeys: Readonly<Record<SceneryFileProblem, CommonKey>> = {
  [SceneryFileProblem.encrypted]: CommonKey.foldersProblemEncrypted,
  [SceneryFileProblem.broken]: CommonKey.foldersProblemBroken,
  [SceneryFileProblem.noTool]: CommonKey.foldersProblemNoTool,
  [SceneryFileProblem.unsupported]: CommonKey.foldersProblemUnsupported,
  [SceneryFileProblem.tooLarge]: CommonKey.foldersProblemTooLarge,
  [SceneryFileProblem.timeout]: CommonKey.foldersProblemTimeout,
  [SceneryFileProblem.missingVolume]: CommonKey.foldersProblemMissingVolume,
  [SceneryFileProblem.nested]: CommonKey.foldersProblemNested,
  [SceneryFileProblem.unreadable]: CommonKey.foldersProblemUnreadable,
};

/** Changes when a folder was read, added or forgotten; not with the progress. */
export function foldersVersion(status: SceneryFoldersStatus | undefined): string {
  return (status?.folders ?? [])
    .map((folder) => `${folder.path}@${folder.scannedAt ?? ''}`)
    .join('|');
}

/** A file below the folder, without the folder's own path. */
export function fileInFolder(folder: string, file: string): string {
  const root = folder.replace(/[\\/]+$/, '');
  return file.startsWith(root) ? file.slice(root.length).replace(/^[\\/]+/, '') || file : file;
}

/** The pack's name, or, when several packs have the airport, "one of: A; B". */
export function packsText(packs: readonly Pick<SceneryFolderPack, 'packName'>[], t: TFunction) {
  const names = [...new Set(packs.map((pack) => pack.packName))];
  return names.length > 1
    ? t(CommonKey.foldersOneOf, { packs: names.join('; ') })
    : (names[0] ?? '');
}

/** A message about plans, with the airports X-Plane cannot load them for. */
export function withMissing(
  text: string,
  notInXPlane: readonly string[] | undefined,
  t: TFunction,
): string {
  if (notInXPlane === undefined || notInXPlane.length === 0) return text;
  // The message may end with a folder's path: a full stop keeps the two apart.
  const sentence = /[.!?]$/.test(text) ? text : `${text}.`;
  return `${sentence} ${t(CommonKey.foldersPlansNotLoad, { idents: notInXPlane.join(', ') })}`;
}

/** What an airport's page says while its scenery is only downloaded; empty when there is nothing. */
export function toInstallLines(
  airport: Pick<AirportDetail, 'installedScenery' | 'sceneryFolder' | 'notInXPlane'> & {
    readonly sceneryPacks?: AirportDetail['sceneryPacks'];
  },
  t: TFunction,
): string[] {
  if (airport.sceneryFolder !== true || airport.installedScenery) return [];
  const waiting = (airport.sceneryPacks ?? []).filter((pack) => pack.file !== undefined);
  return [
    waiting.length === 0
      ? t(CommonKey.airportsToInstall)
      : t(CommonKey.airportsToInstallPacks, { packs: packsText(waiting, t) }),
    ...(airport.notInXPlane === true ? [t(CommonKey.airportsNotInXPlane)] : []),
  ];
}
