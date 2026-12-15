import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AirportDetail, AirportSummary, GeneratorAirport } from '@xtour/core';
import type { AirportSource } from '../airport-source';
import {
  WorldTourAuthor,
  addBuiltInWorldTours,
  WorldToursBatch,
  readWorldTours,
  refreshWorldTourTexts,
  worldTourTags,
  type WorldTour,
} from '../built-in-world-tours';
import { GrandTourLibrary } from '../grand-tour-library';
import { TourApi } from '../tour-api';
import { TourLibrary } from '../tour-library';

const Fields: readonly (readonly [string, number, number])[] = [
  ['XUK0012', 50.43, 30.29667],
  ['XUK000G', 50.27, 28.738],
  ['UKLR', 50.60833, 26.13972],
  ['UKKM', 50.60028, 30.19361],
];

function field([ident, latitude, longitude]: readonly [string, number, number]): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'UA',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 1200, surface: 'grass' }],
  };
}

function source(pool: readonly GeneratorAirport[]): AirportSource {
  return {
    search: () => [] as AirportSummary[],
    airport: (ident) =>
      pool.some((airport) => airport.ident === ident) ? ({ ident } as AirportDetail) : undefined,
    generatorPool: () => pool,
    ourAirportsSnapshot: () => '2026-12-04',
  };
}

const Tour: WorldTour = {
  id: 'world-vfr-test',
  countries: ['UA'],
  aircraftClass: 'light-piston',
  title: { en: 'Test Trail', uk: 'Тестовий шлях' },
  summary: { en: 'A short test.', uk: 'Коротка перевірка.' },
  story: { en: 'The story.', uk: 'Історія.' },
  legs: [
    {
      from: 'XUK0012',
      to: 'XUK000G',
      via: [{ airport: 'UKKM', action: 'low-pass', lat: 50.60028, lon: 30.19361 }],
      briefing: { en: 'Leg one.', uk: 'Етап перший.' },
    },
    {
      from: 'XUK000G',
      to: 'UKLR',
      via: [
        {
          name: { en: 'Ostroh Castle', uk: 'Острозький замок' },
          lat: 50.33,
          lon: 26.52,
        },
      ],
      briefing: { en: 'Leg two.', uk: 'Етап другий.' },
    },
  ],
};

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

async function setUp(pool: readonly GeneratorAirport[] = Fields.map(field)) {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-world-'));
  let ids = 0;
  const api = new TourApi({
    airports: source(pool),
    tours: new TourLibrary(path.join(directory, 'tours'), 'test'),
    grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
    now: () => new Date('2027-05-01T08:00:00.000Z'),
    newId: () => `00000000-0000-4000-8000-${String((ids += 1)).padStart(12, '0')}`,
  });
  return { api, marker: path.join(directory, 'built-in-world-tours.json'), directory };
}

describe('addBuiltInWorldTours', () => {
  it('keeps each leg its own words when the route flies the same two fields more than once', async () => {
    const { api, marker } = await setUp();
    const leg = (from: string, to: string, n: number) => ({
      from,
      to,
      via: [{ name: { en: `Point ${n}`, uk: `Точка ${n}` }, lat: 50.5, lon: 28 + n / 10 }],
      briefing: { en: `Leg ${n}.`, uk: `Етап ${n}.` },
    });
    const BackAndForth: WorldTour = {
      ...Tour,
      legs: [
        leg('XUK0012', 'UKLR', 1),
        leg('UKLR', 'XUK0012', 2),
        leg('XUK0012', 'UKLR', 3),
        leg('UKLR', 'XUK0012', 4),
      ],
    };
    await addBuiltInWorldTours(api, [BackAndForth], marker, 'en');
    const { tours } = await api.listTours({ tag: 'world-vfr' });
    const { tour } = await api.getTour({ id: tours[0]?.id ?? '' });
    expect(tour.legs.map((saved) => saved.booklet?.en)).toEqual([
      'Leg 1.',
      'Leg 2.',
      'Leg 3.',
      'Leg 4.',
    ]);
    expect(tour.legs.map((saved) => saved.waypoints[0]?.name)).toEqual([
      'Point 1',
      'Point 2',
      'Point 3',
      'Point 4',
    ]);
  });

  it('saves a tour with its story, legs briefed and sights on the way, once', async () => {
    const { api, marker } = await setUp();
    expect(await addBuiltInWorldTours(api, [Tour], marker, 'uk')).toEqual({
      added: [Tour.id],
      failed: [],
    });
    const { tours } = await api.listTours({ tag: 'world-vfr' });
    expect(tours).toHaveLength(1);
    const { tour } = await api.getTour({ id: tours[0]?.id ?? '' });
    expect(tour.name).toBe('Тестовий шлях');
    expect(tour.description).toBe('Коротка перевірка.');
    expect(tour.tags).toEqual(['built-in', 'world-vfr', 'vfr', 'country-ua']);
    expect(tour.author?.name).toBe(WorldTourAuthor);
    expect(tour.stops.map((stop) => stop.ident)).toEqual(['XUK0012', 'XUK000G', 'UKLR']);
    expect(tour.briefings?.en).toEqual({ title: 'Test Trail', text: 'The story.' });
    expect(tour.briefings?.uk).toEqual({ title: 'Тестовий шлях', text: 'Історія.' });
    expect(tour.legs[0]?.waypoints[0]).toMatchObject({ ident: 'UKKM', action: 'low-pass' });
    expect(tour.legs[1]?.waypoints[0]).toMatchObject({
      name: 'Острозький замок',
      radiusNm: 1.5,
    });
    expect(tour.legs[1]?.booklet).toEqual({ en: 'Leg two.', uk: 'Етап другий.' });

    expect(await addBuiltInWorldTours(api, [Tour], marker, 'uk')).toEqual({
      added: [],
      failed: [],
    });
    const saved = JSON.parse(await readFile(marker, 'utf8')) as {
      added: string[];
      tours: Record<string, { tourId: string }>;
    };
    expect(saved.added).toEqual([Tour.id]);
    expect(saved.tours[Tour.id]?.tourId).toBe(tours[0]?.id);
  });

  it('leaves a tour X-Plane lacks an airport for to the next start', async () => {
    const { api, marker } = await setUp(Fields.slice(0, 2).map(field));
    const result = await addBuiltInWorldTours(api, [Tour], marker, 'en');
    expect(result.added).toEqual([]);
    expect(result.failed.map((entry) => entry.id)).toEqual([Tour.id]);
    expect((await api.listTours({ tag: 'world-vfr' })).tours).toHaveLength(0);
  });

  it('reports progress batch by batch and keeps the marker up to date', async () => {
    const { api, marker } = await setUp();
    const count = WorldToursBatch + 1;
    const tours = Array.from({ length: count }, (_, index) => ({
      ...Tour,
      id: `world-vfr-test-${String(index)}`,
    }));
    const reports: { done: number; total: number; added: number; finished: boolean }[] = [];
    await addBuiltInWorldTours(api, tours, marker, 'en', (progress) => {
      reports.push({ ...progress, added: progress.added.length });
    });
    expect(reports).toEqual([
      { done: 0, total: count, added: 0, finished: false },
      { done: WorldToursBatch, total: count, added: WorldToursBatch, finished: false },
      { done: count, total: count, added: 1, finished: true },
    ]);
    const saved = JSON.parse(await readFile(marker, 'utf8')) as { added: string[] };
    expect(saved.added).toHaveLength(count);

    const again: unknown[] = [];
    await addBuiltInWorldTours(api, tours, marker, 'en', (progress) => again.push(progress));
    expect(again).toEqual([]);
  });

  it('tags oceanic tours and their countries', () => {
    expect(worldTourTags({ ...Tour, countries: ['WS', 'AS'], oceanic: true })).toEqual([
      'built-in',
      'world-vfr',
      'vfr',
      'oceanic',
      'country-ws',
      'country-as',
    ]);
  });
});

describe('readWorldTours', () => {
  it('reads the tours of a folder and names the broken files', async () => {
    const { directory: folder } = await setUp();
    await writeFile(path.join(folder, 'world-vfr-test.json'), JSON.stringify(Tour));
    await writeFile(path.join(folder, 'world-vfr-bad.json'), '{"id": "x"}');
    await writeFile(path.join(folder, 'README.md'), '# not a tour');
    const read = await readWorldTours(folder);
    expect(read.tours.map((tour) => tour.id)).toEqual([Tour.id]);
    expect(read.broken.map((entry) => entry.file)).toEqual(['world-vfr-bad.json']);
  });

  it('reads a helicopter tour', async () => {
    const { directory: folder } = await setUp();
    const helicopter = { ...Tour, id: 'world-vfr-heli', aircraftClass: 'helicopter' };
    await writeFile(path.join(folder, 'world-vfr-heli.json'), JSON.stringify(helicopter));
    const read = await readWorldTours(folder);
    expect(read.tours.map((tour) => tour.aircraftClass)).toEqual(['helicopter']);
  });

  it('finds no tours where there is no folder', async () => {
    expect(await readWorldTours(path.join(os.tmpdir(), 'xtour-no-such-folder'))).toEqual({
      tours: [],
      broken: [],
    });
  });

  it('ships tours that all read, join up and speak English and Ukrainian', async () => {
    const folder = path.resolve(import.meta.dirname, '..', '..', '..', '..', 'data', 'world-tours');
    const { tours, broken } = await readWorldTours(folder);
    expect(broken).toEqual([]);
    for (const tour of tours) {
      for (const texts of [tour.title, tour.summary, tour.story]) {
        expect(Object.keys(texts).sort(), tour.id).toEqual(['en', 'uk']);
      }
      expect(tour.countries, tour.id).not.toContain('RU');
      expect(tour.countries, tour.id).not.toContain('BY');
      tour.legs.forEach((leg, index) => {
        expect(Object.keys(leg.briefing).sort(), `${tour.id} leg ${index + 1}`).toEqual([
          'en',
          'uk',
        ]);
        if (index > 0)
          expect(leg.from, `${tour.id} leg ${index + 1}`).toBe(tour.legs[index - 1]?.to);
      });
    }
  });
});

describe('refreshWorldTourTexts', () => {
  const Rewritten: WorldTour = {
    ...Tour,
    title: { en: 'Test Loop', uk: 'Тестове коло' },
    story: { en: 'A factual story.', uk: 'Фактична розповідь.' },
  };
  const NoPrevious = new Map();

  async function installed() {
    const context = await setUp();
    await addBuiltInWorldTours(context.api, [Tour], context.marker, 'en');
    const { tours } = await context.api.listTours({ tag: 'world-vfr' });
    return { ...context, id: tours[0]?.id ?? '' };
  }

  it('gives an untouched tour the texts of the new version, once', async () => {
    const { api, marker, id } = await installed();
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious)).toEqual({
      updated: [Tour.id],
      edited: [],
      failed: [],
    });
    const { tour } = await api.getTour({ id });
    expect(tour.name).toBe('Test Loop');
    expect(tour.briefings?.uk?.text).toBe('Фактична розповідь.');
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious)).toEqual({
      updated: [],
      edited: [],
      failed: [],
    });
  });

  it("keeps the pilot's words in a tour the pilot edited", async () => {
    const { api, marker, id } = await installed();
    await api.updateTour({ id, name: 'My Ukraine' });
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious)).toEqual({
      updated: [],
      edited: [Tour.id],
      failed: [],
    });
    expect((await api.getTour({ id })).tour.name).toBe('My Ukraine');
  });

  it('finds a tour added before the marker kept ids, by its airports', async () => {
    const { api, marker, id } = await installed();
    await writeFile(marker, JSON.stringify({ added: [Tour.id] }), 'utf8');
    const previous = new Map([
      [Tour.id, { titles: ['Test Trail', 'Тестовий шлях'], summaries: ['A short test.'] }],
    ]);
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', previous)).toEqual({
      updated: [Tour.id],
      edited: [],
      failed: [],
    });
    expect((await api.getTour({ id })).tour.name).toBe('Test Loop');
  });

  it('does not take a tour a cut-short pass already wrote for an edited one', async () => {
    const { api, marker, id } = await installed();
    // The pass wrote the new texts but stopped before the marker; the old
    // marker knows the tour only by id.
    await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious);
    await writeFile(marker, JSON.stringify({ added: [Tour.id] }), 'utf8');
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious)).toEqual({
      updated: [],
      edited: [],
      failed: [],
    });
    // Recorded as the app's own words: the next version's texts reach it.
    const Next: WorldTour = { ...Rewritten, title: { en: 'Next Loop', uk: 'Наступне коло' } };
    expect(await refreshWorldTourTexts(api, [Next], marker, 'en', NoPrevious)).toEqual({
      updated: [Tour.id],
      edited: [],
      failed: [],
    });
    expect((await api.getTour({ id })).tour.name).toBe('Next Loop');
  });

  it('heals a tour wrongly kept as edited that still holds the shipped texts', async () => {
    const { api, marker, id } = await installed();
    await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious);
    const saved = JSON.parse(await readFile(marker, 'utf8')) as {
      tours: Record<string, { texts: string }>;
    };
    saved.tours[Tour.id] = { ...saved.tours[Tour.id], texts: '' } as { texts: string };
    await writeFile(marker, JSON.stringify(saved), 'utf8');
    await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious);
    const Next: WorldTour = { ...Rewritten, title: { en: 'Next Loop', uk: 'Наступне коло' } };
    await refreshWorldTourTexts(api, [Next], marker, 'en', NoPrevious);
    expect((await api.getTour({ id })).tour.name).toBe('Next Loop');
  });

  it('heals a tour whose repeated legs got the first such leg words before 0.9.8', async () => {
    const context = await setUp();
    const leg = (from: string, to: string, n: number) => ({
      from,
      to,
      via: [{ name: { en: `Point ${n}`, uk: `Точка ${n}` }, lat: 50.5, lon: 28 + n / 10 }],
      briefing: { en: `Leg ${n}.`, uk: `Етап ${n}.` },
    });
    const BackAndForth: WorldTour = {
      ...Tour,
      legs: [leg('XUK0012', 'UKLR', 1), leg('UKLR', 'XUK0012', 2), leg('XUK0012', 'UKLR', 3)],
    };
    await addBuiltInWorldTours(context.api, [BackAndForth], context.marker, 'en');
    const { tours } = await context.api.listTours({ tag: 'world-vfr' });
    const id = tours[0]?.id ?? '';
    // As the old import left it: leg 3 with leg 1's words, kept as edited.
    const { tour } = await context.api.getTour({ id });
    await context.api.updateTour({
      id,
      legs: [{ index: 2, booklet: tour.legs[0]?.booklet ?? {} }],
    });
    const saved = JSON.parse(await readFile(context.marker, 'utf8')) as {
      tours: Record<string, { texts: string }>;
    };
    saved.tours[Tour.id] = { ...saved.tours[Tour.id], texts: '' } as { texts: string };
    await writeFile(context.marker, JSON.stringify(saved), 'utf8');
    expect(
      await refreshWorldTourTexts(context.api, [BackAndForth], context.marker, 'en', NoPrevious),
    ).toMatchObject({ edited: [], failed: [] });
    const healed = (await context.api.getTour({ id })).tour;
    expect(healed.legs.map((saved) => saved.booklet?.en)).toEqual(['Leg 1.', 'Leg 2.', 'Leg 3.']);
  });

  it('goes on past a tour it cannot write, and remembers the rest', async () => {
    const context = await setUp();
    const Other: WorldTour = { ...Tour, id: 'world-vfr-other' };
    await addBuiltInWorldTours(context.api, [Tour, Other], context.marker, 'en');
    const busy = Object.create(context.api) as TourApi;
    let calls = 0;
    busy.updateTour = async (input) => {
      calls += 1;
      if (calls === 1) throw new Error('EPERM: operation not permitted, rename');
      return context.api.updateTour(input);
    };
    const RewrittenOther: WorldTour = { ...Rewritten, id: Other.id };
    expect(
      await refreshWorldTourTexts(
        busy,
        [Rewritten, RewrittenOther],
        context.marker,
        'en',
        NoPrevious,
      ),
    ).toEqual({ updated: [Other.id], edited: [], failed: [Tour.id] });
    expect(
      await refreshWorldTourTexts(
        context.api,
        [Rewritten, RewrittenOther],
        context.marker,
        'en',
        NoPrevious,
      ),
    ).toEqual({ updated: [Tour.id], edited: [], failed: [] });
  });

  const Loop: WorldTour = {
    ...Rewritten,
    legs: [
      ...Rewritten.legs,
      {
        from: 'UKLR',
        to: 'XUK0012',
        via: [{ airport: 'UKKM', action: 'low-pass', lat: 50.60028, lon: 30.19361 }],
        briefing: { en: 'Leg three.', uk: 'Етап третій.' },
      },
    ],
  };

  it('replaces an untouched tour whose route changed, keeping it a favorite', async () => {
    const { api, marker, id } = await installed();
    await api.updateTour({ id, favorite: true });
    expect(await refreshWorldTourTexts(api, [Loop], marker, 'en', NoPrevious)).toEqual({
      updated: [Tour.id],
      edited: [],
      failed: [],
    });
    const { tours } = await api.listTours({ tag: 'world-vfr' });
    expect(tours.map((tour) => [tour.route, tour.favorite])).toEqual([
      [['XUK0012', 'XUK000G', 'UKLR', 'XUK0012'], true],
    ]);
    await expect(api.getTour({ id })).rejects.toThrow();
  });

  it('keeps the old route of a tour the pilot is flying', async () => {
    const { api, marker, id, directory } = await installed();
    const file = path.join(directory, 'tours', `${id}.json`);
    const saved = JSON.parse(await readFile(file, 'utf8')) as { progress: { status: string } };
    saved.progress.status = 'in-progress';
    await writeFile(file, JSON.stringify(saved), 'utf8');
    expect(await refreshWorldTourTexts(api, [Loop], marker, 'en', NoPrevious)).toEqual({
      updated: [],
      edited: [Tour.id],
      failed: [],
    });
    expect((await api.getTour({ id })).tour.stops).toHaveLength(3);
  });

  it('finds a tour of an older version by the route it shipped with', async () => {
    const { api, marker } = await installed();
    await writeFile(marker, JSON.stringify({ added: [Tour.id] }), 'utf8');
    const previous = new Map([
      [
        Tour.id,
        {
          titles: ['Test Trail'],
          summaries: ['A short test.'],
          routes: ['XUK0012 XUK000G UKLR'],
        },
      ],
    ]);
    expect(await refreshWorldTourTexts(api, [Loop], marker, 'en', previous)).toEqual({
      updated: [Tour.id],
      edited: [],
      failed: [],
    });
    const { tours } = await api.listTours({ tag: 'world-vfr' });
    expect(tours.map((tour) => tour.legs)).toEqual([3]);
  });

  it('leaves alone a tour the pilot deleted', async () => {
    const { api, marker, id } = await installed();
    await api.removeTour({ id });
    expect(await refreshWorldTourTexts(api, [Rewritten], marker, 'en', NoPrevious)).toEqual({
      updated: [],
      edited: [],
      failed: [],
    });
  });
});
