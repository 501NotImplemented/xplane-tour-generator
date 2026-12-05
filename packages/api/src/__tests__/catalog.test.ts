import { describe, expect, it } from 'vitest';
import { CatalogIndex, CatalogProblemCode, buildCatalogIndex, packageUrl } from '../catalog';
import { writePackage } from '../tour-package';
import { sampleTour } from './tour-fixture';

const options = { now: new Date('2026-12-05T10:00:00Z'), cycleAt: new Date('2026-12-05') };
const authored = (id?: string) => ({
  ...sampleTour(id),
  author: { name: 'Pilot', source: 'user' as const },
  description: 'A short hop over the Rhine.',
});

describe('the catalog index', () => {
  it('lists each package with its checksum and size', () => {
    const bytes = writePackage(authored(), options);
    const { index, problems } = buildCatalogIndex([{ path: 'tours/sample-hop.xtour', bytes }], {
      name: 'Test catalog',
      now: options.now,
    });
    expect(problems).toEqual([]);
    expect(CatalogIndex.parse(index)).toEqual(index);
    expect(index.tours).toHaveLength(1);
    expect(index.tours[0]).toMatchObject({
      name: 'Sample hop',
      authors: ['Pilot'],
      license: 'CC-BY-4.0',
      route: ['EDFE', 'EDFM'],
      package: { path: 'tours/sample-hop.xtour', bytes: bytes.byteLength },
    });
    expect(index.tours[0]?.package.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('leaves out packages with a problem and says why', () => {
    const good = writePackage(authored(), options);
    const { index, problems } = buildCatalogIndex(
      [
        { path: 'tours/a.xtour', bytes: good },
        { path: 'tours/b.xtour', bytes: good },
        {
          path: 'tours/c.xtour',
          bytes: writePackage(sampleTour('00000000-0000-4000-8000-000000000043'), options),
        },
        { path: 'tours/d.xtour', bytes: new Uint8Array([1, 2, 3]) },
        {
          path: 'tours/e.xtour',
          bytes: writePackage(authored('00000000-0000-4000-8000-000000000044'), options),
        },
      ],
      { name: 'Test', now: options.now, knows: (ident) => ident !== 'EDFM' },
    );
    expect(problems.map((problem) => [problem.path, problem.code])).toEqual([
      ['tours/a.xtour', CatalogProblemCode.unknownAirport],
      ['tours/b.xtour', CatalogProblemCode.unknownAirport],
      ['tours/c.xtour', CatalogProblemCode.noAuthor],
      ['tours/c.xtour', CatalogProblemCode.unknownAirport],
      ['tours/d.xtour', CatalogProblemCode.badPackage],
      ['tours/e.xtour', CatalogProblemCode.unknownAirport],
    ]);
    expect(index.tours).toEqual([]);
    const twice = buildCatalogIndex(
      [
        { path: 'tours/a.xtour', bytes: good },
        { path: 'tours/b.xtour', bytes: good },
      ],
      { name: 'Test', now: options.now },
    );
    expect(twice.problems.map((problem) => problem.code)).toEqual([CatalogProblemCode.duplicateId]);
    expect(twice.index.tours).toHaveLength(1);
  });

  it('finds a package beside the index, and refuses paths outside the catalog', () => {
    expect(
      packageUrl('https://example.org/catalog/index.json', {
        package: { path: 'tours/a.xtour', sha256: '', bytes: 0 },
      }),
    ).toBe('https://example.org/catalog/tours/a.xtour');
    const index = {
      format: 'xtour-catalog',
      formatVersion: 1,
      name: 'Bad',
      generatedAt: '2026-12-05T00:00:00Z',
      tours: [],
    };
    expect(CatalogIndex.safeParse(index).success).toBe(true);
    const entry = buildCatalogIndex(
      [{ path: 'tours/a.xtour', bytes: writePackage(authored(), options) }],
      { name: 'x', now: options.now },
    ).index.tours[0];
    expect(
      buildCatalogIndex(
        [
          { path: 'a.xtour', bytes: writePackage(authored(), options) },
          { path: 'tours/../a.xtour', bytes: writePackage(authored(), options) },
        ],
        { name: 'x', now: options.now },
      ).problems.map((problem) => problem.code),
    ).toEqual([CatalogProblemCode.badPath, CatalogProblemCode.badPath]);
    for (const path of ['../a.xtour', '/a.xtour', 'https://evil.example/a.xtour', 'tours/a.zip']) {
      expect(
        CatalogIndex.safeParse({
          ...index,
          tours: [{ ...entry, package: { ...entry?.package, path } }],
        }).success,
      ).toBe(false);
    }
  });
});
