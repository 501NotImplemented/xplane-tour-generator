import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { AircraftClassId, GrandTourFormat, type GrandTour } from '@xtour/core';
import {
  isGrandTourPackage,
  readGrandTourPackage,
  stagePackageName,
  writeGrandTourPackage,
} from '../grand-tour-package';
import { PackageErrorCode, readPackage, writePackage } from '../tour-package';
import { sampleTour } from './tour-fixture';

const at = new Date('2026-12-07T12:00:00Z');
const firstId = '00000000-0000-4000-8000-000000000051';
const secondId = '00000000-0000-4000-8000-000000000052';

const grandTour: GrandTour = {
  format: GrandTourFormat.name,
  formatVersion: GrandTourFormat.version,
  id: '00000000-0000-4000-8000-000000000050',
  name: 'Every field',
  createdAt: at.toISOString(),
  updatedAt: at.toISOString(),
  request: {
    countries: ['DE'],
    regions: [],
    aircraftClass: AircraftClassId.lightPiston,
    start: 'EDFE',
    returnHome: false,
    stageLegs: 6,
    skipVisited: true,
    onlyInstalledScenery: false,
    avoidHubs: true,
    allowClosed: false,
    allowMilitary: false,
  },
  targets: ['EDFM'],
  unreachable: [],
  stages: [
    { number: 1, tourId: firstId, idents: ['EDFE', 'EDFM'] },
    { number: 2, tourId: secondId, idents: ['EDFM', 'EDFE'] },
  ],
  replans: 0,
};

const stagePackages = (): Map<number, Uint8Array> =>
  new Map([
    [1, writePackage(sampleTour(firstId), { now: at, cycleAt: at })],
    [2, writePackage(sampleTour(secondId), { now: at, cycleAt: at })],
  ]);

const written = (): Uint8Array => writeGrandTourPackage(grandTour, stagePackages(), at);

/** The files of the package, changed, packed again (the manifest left as it was). */
function repack(change: (files: Record<string, Uint8Array>) => void): Uint8Array {
  const files = unzipSync(written());
  change(files);
  return zipSync(files);
}

const refusedWith = (code: string, bytes: Uint8Array) =>
  expect(() => readGrandTourPackage(bytes)).toThrow(expect.objectContaining({ code }));

describe('grand tour packages', () => {
  it('packs the grand tour, a manifest, a license and each part as a tour package', () => {
    const files = unzipSync(written());
    expect(Object.keys(files).sort()).toEqual([
      'LICENSE',
      'grand-tour.json',
      'manifest.json',
      'stages/001.xtour',
      'stages/002.xtour',
    ]);
    const read = readGrandTourPackage(written());
    expect(read.grandTour).toEqual(grandTour);
    expect(read.manifest).toMatchObject({ id: grandTour.id, stages: 2, countries: ['DE'] });
    expect(read.stages.map((stage) => [stage.number, stage.read.tour.id])).toEqual([
      [1, firstId],
      [2, secondId],
    ]);
  });

  it('gives the same bytes for the same grand tour', () => {
    expect(written()).toEqual(written());
  });

  it('tells a grand tour package from a tour package', () => {
    expect(isGrandTourPackage(written())).toBe(true);
    expect(isGrandTourPackage(writePackage(sampleTour(), { now: at, cycleAt: at }))).toBe(false);
    expect(isGrandTourPackage(strToU8('not a zip'))).toBe(false);
    expect(() => readPackage(written())).toThrow(/grand tour/);
  });

  it('refuses a changed file, a file not allowed and a missing part', () => {
    refusedWith(
      PackageErrorCode.checksum,
      repack((files) => {
        files['grand-tour.json'] = strToU8(JSON.stringify({ ...grandTour, name: 'Changed' }));
      }),
    );
    refusedWith(
      PackageErrorCode.forbiddenFile,
      repack((files) => {
        files['stages/run.js'] = strToU8('alert(1)');
      }),
    );
    refusedWith(
      PackageErrorCode.missingFile,
      zipSync(
        Object.fromEntries(
          Object.entries(unzipSync(written())).filter(([name]) => name !== stagePackageName(2)),
        ),
      ),
    );
    refusedWith(PackageErrorCode.notZip, strToU8('not a zip'));
  });

  it('refuses a part that is another tour than the grand tour names', () => {
    const swapped = new Map([
      [1, writePackage(sampleTour(secondId), { now: at, cycleAt: at })],
      [2, writePackage(sampleTour(firstId), { now: at, cycleAt: at })],
    ]);
    refusedWith(PackageErrorCode.badManifest, writeGrandTourPackage(grandTour, swapped, at));
  });
});
