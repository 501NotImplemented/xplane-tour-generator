import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SceneryFolderReport } from '@xtour/core';
import { SceneryFolderPage, slimSceneryFolders } from '../mcp-server';

const folder = path.resolve('/scenery');
const airport = (ident: string, isoCountry: string) => ({
  ident,
  name: ident,
  isoCountry,
  longestRunwayMeters: 900,
  installed: false,
  inXPlane: true,
  packs: [{ packName: `${ident} pack`, file: path.join(folder, `${ident}.zip`) }],
});
const report: SceneryFolderReport = {
  path: folder,
  state: 'ready',
  scannedAt: '2026-12-25T00:00:00Z',
  files: 4,
  airports: [airport('KSMO', 'US'), airport('CYVR', 'CA')],
  problems: [{ file: path.join(folder, 'bad.zip'), problem: 'broken' }],
  withoutAirports: [path.join(folder, 'trees.zip')],
};

describe('list_scenery_folders', () => {
  it('names packs and files without their whole paths, by country when asked', () => {
    const [all] = slimSceneryFolders({ folders: [report] }).folders;
    expect(all?.airports.map((each) => each.packs)).toEqual([['KSMO pack'], ['CYVR pack']]);
    expect(all?.problems).toEqual([{ file: 'bad.zip', problem: 'broken' }]);
    expect(all?.withoutAirports).toBe(1);
    const [usa] = slimSceneryFolders({ folders: [report] }, { countries: ['US'] }).folders;
    expect(usa?.airports.map((each) => each.ident)).toEqual(['KSMO']);
  });

  it('lists what is still to install, a page at a time', () => {
    const many = Array.from({ length: SceneryFolderPage + 1 }, (_, i) => airport(`X${i}`, 'US'));
    const folders = [
      { ...report, airports: [...many, { ...airport('KBUR', 'US'), installed: true }] },
    ];
    const [first] = slimSceneryFolders({ folders }).folders;
    expect(first).toMatchObject({
      toInstall: SceneryFolderPage + 1,
      alreadyInstalled: 1,
      nextOffset: SceneryFolderPage,
    });
    const [rest] = slimSceneryFolders({ folders }, { offset: first?.nextOffset ?? 0 }).folders;
    expect(rest?.airports.map((each) => each.ident)).toEqual([`X${SceneryFolderPage}`]);
    expect(rest).not.toHaveProperty('nextOffset');
  });
});
