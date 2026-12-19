import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { TourLibrary } from '../tour-library';
import { sampleTour } from './tour-fixture';

let directory = '';
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function library(): Promise<TourLibrary> {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-library-'));
  return new TourLibrary(path.join(directory, 'tours'), 'test');
}

describe('tour library', () => {
  it('creates, reads and lists tours; never takes the file of another', async () => {
    const tours = await library();
    await tours.create(sampleTour());
    expect(await tours.get(sampleTour().id)).toEqual(sampleTour());
    await expect(tours.create(sampleTour())).rejects.toMatchObject({ code: 'EEXIST' });
    const listing = await tours.list({ query: 'mannheim' });
    expect(listing.tours.map((tour) => tour.route)).toEqual([['EDFE', 'EDFM']]);
    expect((await tours.list({ query: 'lviv' })).tours).toEqual([]);
  });

  it('keeps the version an update replaces, and moves deleted tours to the trash', async () => {
    const tours = await library();
    await tours.create(sampleTour());
    await tours.update({ ...sampleTour(), name: 'Renamed', version: '1.0.1' });
    expect((await tours.get(sampleTour().id))?.name).toBe('Renamed');
    const history = await tours.history(sampleTour().id);
    expect(history).toEqual(['20261204-100000000-v1.0.0.json']);
    expect(await tours.remove(sampleTour().id, new Date('2026-12-05T00:00:00Z'))).toBe(true);
    expect(await tours.get(sampleTour().id)).toBeUndefined();
    expect(await readdir(path.join(directory, 'tours', 'trash'))).toHaveLength(1);
    expect(await tours.remove(sampleTour().id, new Date())).toBe(false);
  });

  it('changes a tour as it is now: writes in this process and in another are both kept', async () => {
    const tours = await library();
    await tours.create(sampleTour());
    const id = sampleTour().id;
    // Two changes at once in this process: the second waits for the first.
    await Promise.all([
      tours.modify(id, (tour) => ({ ...tour, name: 'Renamed' })),
      tours.modify(id, (tour) => ({ ...tour, description: 'Described' })),
    ]);
    expect(await tours.get(id)).toMatchObject({ name: 'Renamed', description: 'Described' });

    // Another process (the MCP server) writes the tour between the read and the write.
    const file = path.join(directory, 'tours', `${id}.json`);
    let runs = 0;
    const changed = await tours.modify(id, async (tour) => {
      runs += 1;
      if (runs === 1) {
        const saved = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
        await writeFile(file, JSON.stringify({ ...saved, favorite: true }));
      }
      return { ...tour, tags: ['kept'] };
    });
    expect(runs).toBe(2);
    expect(changed).toMatchObject({ favorite: true, tags: ['kept'], name: 'Renamed' });
    expect(await tours.get(id)).toMatchObject({ favorite: true, tags: ['kept'] });

    // No change, and no such tour.
    expect(await tours.modify(id, () => undefined)).toMatchObject({ tags: ['kept'] });
    expect(await tours.modify('00000000-0000-4000-8000-000000000000', (tour) => tour)).toBe(
      undefined,
    );
  });

  it('keeps the listing in step with changes made by itself and by others', async () => {
    const tours = await library();
    await tours.create(sampleTour());
    expect((await tours.list()).tours.map((tour) => tour.name)).toEqual([sampleTour().name]);
    await tours.update({ ...sampleTour(), name: 'Renamed', version: '1.0.1' });
    expect((await tours.list({ query: 'renamed' })).tours).toHaveLength(1);
    // Another process (the MCP server) writes the file: a later time and size tell.
    const file = path.join(directory, 'tours', `${sampleTour().id}.json`);
    const saved = JSON.parse(await readFile(file, 'utf8')) as { name: string };
    await writeFile(file, JSON.stringify({ ...saved, name: 'Changed Elsewhere' }));
    await utimes(file, new Date(), new Date(Date.now() + 60_000));
    expect((await tours.list()).tours.map((tour) => tour.name)).toEqual(['Changed Elsewhere']);
    await rm(file);
    expect((await tours.list()).tours).toEqual([]);
  });

  it('lists files that are not tours as problems and reads no paths from ids', async () => {
    const tours = await library();
    await mkdir(path.join(directory, 'tours'), { recursive: true });
    await writeFile(path.join(directory, 'tours', 'broken.json'), '{ not json');
    const listing = await tours.list();
    expect(listing.problems.map((problem) => problem.file)).toEqual(['broken.json']);
    expect(await tours.get('../../secrets')).toBeUndefined();
  });

  it('turns M4 drafts into tours and moves the drafts to the history', async () => {
    const tours = await library();
    const folder = path.join(directory, 'tours');
    await mkdir(folder, { recursive: true });
    const tour = sampleTour();
    const airport = (stop: (typeof tour.stops)[number]) => ({
      ...stop,
      kind: 'land',
      closed: false,
      airportType: 'small_airport',
      scheduledService: false,
      installedScenery: false,
      military: false,
      runways: [],
    });
    const draft = {
      format: 'xtour-draft',
      version: 1,
      name: 'Old save',
      savedAt: '2026-12-01T10:00:00.000Z',
      request: {
        topology: 'point-to-point',
        departure: 'EDFE',
        destination: 'EDFM',
        stops: 0,
        aircraftClass: 'light-piston',
        seed: 1,
        plannedAt: '2027-06-15T06:00:00.000Z',
      },
      rank: 1,
      candidate: {
        airports: tour.stops.map(airport),
        legs: tour.legs,
        totalNm: 29.9,
        flightMinutes: 31,
        days: 1,
        score: {
          legFit: 0,
          variety: 0,
          scenery: 0,
          gaSuitability: 0,
          alternates: 0,
          spread: 0,
          daylight: 100,
          total: 10,
        },
        warnings: [],
      },
      provenance: { kind: 'calculated', sources: ['apt.dat'], at: '2026-12-01T10:00:00.000Z' },
    };
    await writeFile(path.join(folder, 'old-save-20261201-100000.json'), JSON.stringify(draft));
    const listing = await tours.list();
    expect(listing.problems).toEqual([]);
    expect(listing.tours.map((summary) => summary.name)).toEqual(['Old save']);
    const moved = await readFile(
      path.join(folder, 'history', 'drafts', 'old-save-20261201-100000.json'),
      'utf8',
    );
    expect(JSON.parse(moved)).toMatchObject({ format: 'xtour-draft' });
  });
});
