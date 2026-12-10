import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LogbookFolder, XPlaneLogbookReader } from '../xplane-logbook-reader';

const Line = '2 270615  EDFE  EDFM   1   0.5   0.5   0.0   0.0   D-EABC  C172';

describe('XPlaneLogbookReader', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'xtour-logbook-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('reads every pilot logbook and says when the files changed', async () => {
    const folder = path.join(root, ...LogbookFolder);
    await mkdir(folder, { recursive: true });
    await writeFile(
      path.join(folder, 'X-Plane Pilot.txt'),
      `I
1 Version
${Line}
99
`,
    );
    const reader = new XPlaneLogbookReader(() => root);
    const first = await reader.read();
    expect(first.changed).toBe(true);
    expect(first.entries.map((entry) => entry.to)).toEqual(['EDFM']);
    expect((await reader.read()).changed).toBe(false);
    await writeFile(
      path.join(folder, 'Second.txt'),
      `${Line.replace('EDFM', 'EDFS')}
`,
    );
    const second = await reader.read();
    expect(second.changed).toBe(true);
    expect(second.entries).toHaveLength(2);
  });

  it('gives nothing without X-Plane or without logbooks', async () => {
    expect((await new XPlaneLogbookReader(() => null).read()).entries).toEqual([]);
    expect((await new XPlaneLogbookReader(() => root).read()).entries).toEqual([]);
  });

  it('reads the logbook file or folder the pilot named, outside X-Plane', async () => {
    const file = path.join(root, 'backup', 'My logbook.txt');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${Line}\n`);
    const fromFile = new XPlaneLogbookReader(
      () => null,
      () => file,
    );
    expect(fromFile.where()).toBe(file);
    expect((await fromFile.read()).entries.map((entry) => entry.to)).toEqual(['EDFM']);
    const fromFolder = new XPlaneLogbookReader(
      () => root,
      () => path.dirname(file),
    );
    expect((await fromFolder.read()).entries).toHaveLength(1);
    expect(
      new XPlaneLogbookReader(
        () => root,
        () => ' ',
      ).where(),
    ).toBe(path.join(root, ...LogbookFolder));
  });
});
