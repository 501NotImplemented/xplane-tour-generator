import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { PackageErrorCode, readPackage, writePackage } from '../tour-package';
import { sampleTour } from './tour-fixture';

const at = new Date('2026-12-04T12:00:00Z');
const options = { now: at, cycleAt: at };

/** The files of a package, changed, packed again. */
function repack(change: (files: Record<string, Uint8Array>) => void): Uint8Array {
  const files = unzipSync(writePackage(sampleTour(), options));
  change(files);
  return zipSync(files);
}

const refusedWith = (code: string, bytes: Uint8Array) =>
  expect(() => readPackage(bytes)).toThrow(expect.objectContaining({ code }));

describe('tour packages', () => {
  it('packs the tour, a manifest with checksums, a license and FMS and Little Navmap plans per leg', () => {
    const files = unzipSync(writePackage(sampleTour(), options));
    expect(Object.keys(files).sort()).toEqual([
      'LICENSE',
      'manifest.json',
      'plans/sample-hop-01-EDFE-EDFM.fms',
      'plans/sample-hop-01-EDFE-EDFM.lnmpln',
      'tour.json',
    ]);
    const read = readPackage(writePackage(sampleTour(), options));
    expect(read.tour).toEqual(sampleTour());
    expect(read.manifest).toMatchObject({ id: sampleTour().id, license: 'CC-BY-4.0' });
    expect(read.skipped).toEqual([]);
  });

  it('carries the scenery the tour recommends, and refuses a link that is not http(s)', () => {
    const item = {
      name: 'EDFE Egelsbach',
      url: 'https://example.org/edfe',
      ident: 'EDFE',
      payware: false,
      required: true,
    };
    const scenic = { ...sampleTour(), scenery: [item] };
    expect(readPackage(writePackage(scenic, options)).tour.scenery).toEqual([item]);
    const unsafe = { ...sampleTour(), scenery: [{ ...item, url: 'file:///C:/x' }] };
    expect(() => readPackage(writePackage(unsafe, options))).toThrow(
      expect.objectContaining({ code: PackageErrorCode.badTour }),
    );
  });

  it("leaves the author's test flights out", () => {
    const tested = {
      ...sampleTour(),
      testFly: { startedAt: '2026-12-04T10:00:00.000Z', legs: [] },
    };
    expect(readPackage(writePackage(tested, options)).tour.testFly).toBeUndefined();
  });

  it('gives the same bytes for the same tour', () => {
    expect(writePackage(sampleTour(), options)).toEqual(writePackage(sampleTour(), options));
  });

  it('refuses what is not a package, unsafe paths and anything that could run', () => {
    refusedWith(PackageErrorCode.notZip, strToU8('not a zip'));
    refusedWith(
      PackageErrorCode.unsafePath,
      repack((files) => {
        files['../evil.json'] = strToU8('{}');
      }),
    );
    refusedWith(
      PackageErrorCode.forbiddenFile,
      repack((files) => {
        files['media/run.exe'] = strToU8('MZ');
      }),
    );
    refusedWith(
      PackageErrorCode.forbiddenFile,
      repack((files) => {
        files['briefing/en.html'] = strToU8('<script></script>');
      }),
    );
    refusedWith(
      PackageErrorCode.missingFile,
      repack((files) => {
        delete files['tour.json'];
      }),
    );
  });

  it('refuses a file that does not match its checksum', () => {
    refusedWith(
      PackageErrorCode.checksum,
      repack((files) => {
        const tour = { ...sampleTour(), name: 'Changed' };
        files['tour.json'] = strToU8(JSON.stringify(tour));
      }),
    );
  });

  it('skips files it does not use or the manifest does not cover', () => {
    const read = readPackage(
      repack((files) => {
        files['notes.txt'] = strToU8('hello');
        files['media/badge.png'] = new Uint8Array([1, 2, 3]);
      }),
    );
    expect(read.skipped).toEqual(['media/badge.png', 'notes.txt']);
  });

  it('refuses a package that is too large', () => {
    refusedWith(PackageErrorCode.tooLarge, new Uint8Array(21 * 1024 * 1024));
  });
});
