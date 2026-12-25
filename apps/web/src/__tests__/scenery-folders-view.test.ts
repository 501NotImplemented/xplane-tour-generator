import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { CommonKey, FolderScenery, type SceneryFoldersStatus } from '@xtour/core';
import {
  DefaultGeneratorForm,
  toRequestBody,
  toSurpriseBody,
  withRequest,
} from '../generator-form';
import {
  fileInFolder,
  foldersVersion,
  packsText,
  toInstallLines,
  withMissing,
} from '../scenery-folders-view';

/** Echoes the key and its values, so a test sees what would be translated. */
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

describe('scenery folders in the pages', () => {
  it('names the pack, or the choice when several have the airport', () => {
    expect(packsText([{ packName: 'A' }, { packName: 'A' }], t)).toBe('A');
    expect(packsText([{ packName: 'A' }, { packName: 'B' }], t)).toBe(
      `${CommonKey.foldersOneOf} {"packs":"A; B"}`,
    );
  });

  it('says a file by its place in the folder', () => {
    expect(fileInFolder('D:\\Scenery\\USA\\', 'D:\\Scenery\\USA\\CA\\KSMO.zip')).toBe(
      'CA\\KSMO.zip',
    );
    expect(fileInFolder('D:\\Scenery', 'D:\\Scenery')).toBe('D:\\Scenery');
  });

  it('never calls downloaded scenery installed, and is silent once it is', () => {
    const waiting = {
      installedScenery: false,
      sceneryFolder: true,
      notInXPlane: true,
      sceneryPacks: [{ packName: 'KSMO', kind: 'available', file: 'D:/KSMO.zip' }],
    } as const;
    expect(toInstallLines(waiting, t)).toEqual([
      `${CommonKey.airportsToInstallPacks} {"packs":"KSMO"}`,
      CommonKey.airportsNotInXPlane,
    ]);
    expect(toInstallLines({ ...waiting, installedScenery: true }, t)).toEqual([]);
    expect(toInstallLines({ installedScenery: false }, t)).toEqual([]);
  });

  it('warns about plans X-Plane cannot load', () => {
    expect(withMissing('Written.', undefined, t)).toBe('Written.');
    expect(withMissing('Written.', ['XAAA'], t)).toBe(
      `Written. ${CommonKey.foldersPlansNotLoad} {"idents":"XAAA"}`,
    );
    expect(withMissing('Written to D:/FMS plans', ['XAAA'], t)).toContain('FMS plans. ');
  });

  it('has a new version after a scan, not with its progress', () => {
    const folder = { path: 'D:/S', scannedAt: '1' };
    const status = { folders: [folder], scanning: null } as unknown as SceneryFoldersStatus;
    const running = { ...status, scanning: { path: 'D:/S', done: 1, total: 9 } };
    expect(foldersVersion(running)).toBe(foldersVersion(status));
    expect(
      foldersVersion({ ...status, folders: [{ ...folder, scannedAt: '2' }] } as never),
    ).not.toBe(foldersVersion(status));
  });

  it('sends the choice of the form and takes it back from a request', () => {
    const form = { ...DefaultGeneratorForm, folderScenery: FolderScenery.only };
    expect(toRequestBody(DefaultGeneratorForm, null).folderScenery).toBe(FolderScenery.prefer);
    expect(toRequestBody(form, null).folderScenery).toBe(FolderScenery.only);
    expect(toSurpriseBody(form, null).folderScenery).toBe(FolderScenery.only);
    const request = {
      topology: form.topology,
      departure: 'KSMO',
      stops: 2,
      aircraftClass: form.aircraftClass,
      seed: 1,
      plannedAt: '2027-06-15T06:00:00.000Z',
      folderScenery: FolderScenery.ignore,
    };
    expect(withRequest(form, request).folderScenery).toBe(FolderScenery.ignore);
  });
});
