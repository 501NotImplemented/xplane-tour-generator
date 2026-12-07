import { describe, expect, it } from 'vitest';
import { buildCatalogIndex } from '../catalog';
import {
  CatalogErrorCode,
  CatalogService,
  isCatalogUrl,
  type CachedIndex,
  type CatalogCache,
} from '../catalog-client';
import { writePackage } from '../tour-package';
import { sampleTour } from './tour-fixture';

const IndexUrl = 'https://example.org/catalog/index.json';
const PackageAddress = 'https://example.org/catalog/tours/sample-hop.xtour';
const now = new Date('2026-12-05T10:00:00Z');

function catalog(version = '1.0.0') {
  const tour = { ...sampleTour(), version, author: { name: 'Pilot', source: 'user' as const } };
  const bytes = writePackage(tour, { now, cycleAt: now });
  const { index } = buildCatalogIndex([{ path: 'tours/sample-hop.xtour', bytes }], {
    name: 'Test catalog',
    now,
  });
  return { tour, bytes, index };
}

function memoryCache(): CatalogCache & { kept: Map<string, CachedIndex> } {
  const kept = new Map<string, CachedIndex>();
  return {
    kept,
    read: async (url) => kept.get(url),
    write: async (cached) => void kept.set(cached.url, cached),
  };
}

function service(options: {
  files: Record<string, Uint8Array>;
  installed?: string;
  cache?: CatalogCache;
  offline?: boolean;
  at?: Date;
}) {
  const asked: string[] = [];
  const imported: Uint8Array[] = [];
  const catalogService = new CatalogService({
    urls: () => [IndexUrl],
    fetchBytes: async (url) => {
      asked.push(url);
      if (options.offline === true) throw new Error('offline');
      const file = options.files[url];
      if (file === undefined) throw new Error('404');
      return file;
    },
    cache: options.cache ?? memoryCache(),
    installedVersion: async () => options.installed,
    importPackage: async (bytes) => void imported.push(bytes),
    now: () => options.at ?? now,
  });
  return { catalogService, asked, imported };
}

const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe('the catalogs the user follows', () => {
  it('takes HTTPS addresses, and HTTP only on this computer', () => {
    expect(isCatalogUrl(IndexUrl)).toBe(true);
    expect(isCatalogUrl('http://127.0.0.1:8080/index.json')).toBe(true);
    expect(isCatalogUrl('http://example.org/index.json')).toBe(false);
    expect(isCatalogUrl('file:///C:/index.json')).toBe(false);
    expect(isCatalogUrl('https://user:pass@example.org/index.json')).toBe(false);
    expect(isCatalogUrl('not a url')).toBe(false);
  });

  it('lists tours with what the library has, and downloads one after checking it', async () => {
    const { bytes, index, tour } = catalog('1.0.1');
    const { catalogService, imported } = service({
      files: { [IndexUrl]: json(index), [PackageAddress]: bytes },
      installed: '1.0.0',
    });
    const [view] = await catalogService.browse();
    expect(view).toMatchObject({ url: IndexUrl, name: 'Test catalog', error: null });
    expect(view?.tours[0]).toMatchObject({ id: tour.id, installedVersion: '1.0.0', update: true });
    expect(await catalogService.install(IndexUrl, tour.id)).toEqual({
      id: tour.id,
      version: '1.0.1',
    });
    expect(imported).toEqual([bytes]);
  });

  it('shows a tour from its checked package with its cover, without importing it', async () => {
    // A PNG signature is enough for the type check.
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const tour = {
      ...sampleTour(),
      author: { name: 'Pilot', source: 'user' as const },
      cover: {
        mediaType: 'image/png' as const,
        version: '0123456789abcdef',
        credit: 'Photo: Pilot',
      },
    };
    const bytes = writePackage(tour, {
      now,
      cycleAt: now,
      cover: { mediaType: 'image/png', bytes: png },
    });
    const { index, problems } = buildCatalogIndex([{ path: 'tours/sample-hop.xtour', bytes }], {
      name: 'Test catalog',
      now,
    });
    expect(problems).toEqual([]);
    const { catalogService, imported } = service({
      files: { [IndexUrl]: json(index), [PackageAddress]: bytes },
    });
    const preview = await catalogService.preview(IndexUrl, tour.id);
    expect(preview.tour.id).toBe(tour.id);
    expect(preview.cover).toEqual({
      url: `data:image/png;base64,${Buffer.from(png).toString('base64')}`,
      credit: 'Photo: Pilot',
    });
    expect(imported).toEqual([]);

    const plain = catalog();
    const { catalogService: other } = service({
      files: { [IndexUrl]: json(plain.index), [PackageAddress]: plain.bytes },
    });
    expect((await other.preview(IndexUrl, plain.tour.id)).cover).toBeNull();
  });

  it('refuses a package that does not match the index', async () => {
    const { index, tour } = catalog();
    const other = writePackage(
      { ...sampleTour(), name: 'Changed', author: { name: 'X', source: 'user' } },
      { now, cycleAt: now },
    );
    const { catalogService, imported } = service({
      files: { [IndexUrl]: json(index), [PackageAddress]: other },
    });
    await expect(catalogService.install(IndexUrl, tour.id)).rejects.toMatchObject({
      code: CatalogErrorCode.checksum,
    });
    expect(imported).toEqual([]);
  });

  it('does not download what the library already has, or from a catalog not followed', async () => {
    const { bytes, index, tour } = catalog();
    const { catalogService } = service({
      files: { [IndexUrl]: json(index), [PackageAddress]: bytes },
      installed: '1.0.0',
    });
    await expect(catalogService.install(IndexUrl, tour.id)).rejects.toMatchObject({
      code: CatalogErrorCode.installed,
    });
    await expect(
      catalogService.install('https://other.example/index.json', tour.id),
    ).rejects.toMatchObject({
      code: CatalogErrorCode.notFollowed,
    });
  });

  it('keeps the index, and shows the kept list when the catalog cannot be reached', async () => {
    const { index } = catalog();
    const cache = memoryCache();
    const first = service({ files: { [IndexUrl]: json(index) }, cache });
    await first.catalogService.browse();
    await first.catalogService.browse();
    expect(first.asked).toEqual([IndexUrl]);

    const later = service({
      files: {},
      cache,
      offline: true,
      at: new Date('2026-12-06T10:00:00Z'),
    });
    const [view] = await later.catalogService.browse();
    expect(view?.error).toBe('offline');
    expect(view?.fetchedAt).toBe(now.toISOString());
    expect(view?.tours).toHaveLength(1);
  });

  it('says so when the address gives no catalog index', async () => {
    const { catalogService } = service({ files: { [IndexUrl]: json({ hello: 'world' }) } });
    const [view] = await catalogService.browse();
    expect(view?.error).toMatch(/catalog index/);
    expect(view?.tours).toEqual([]);
  });
});
