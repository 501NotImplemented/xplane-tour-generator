import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TimetableIssue } from '@xtour/core';
import { ImportTimetableInput, TimetableLibrary } from '../timetable-library';
import { TourApi } from '../tour-api';
import type { AirportSource } from '../airport-source';

const places: Readonly<Record<string, { latitude: number; longitude: number }>> = {
  UKLL: { latitude: 49.8125, longitude: 23.9561 },
  UKKK: { latitude: 50.4017, longitude: 30.4497 },
};
const airports = {
  airport: (ident: string) => places[ident],
  generatorPool: () => [],
} as unknown as AirportSource;

let directory = '';
afterEach(async () => {
  if (directory !== '') await rm(directory, { recursive: true, force: true });
});

describe('timetables read from a picture', () => {
  it('fills an airport board from its origin, checks the lines, and keeps it only when asked', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-timetables-'));
    const library = new TimetableLibrary(directory);
    const api = new TourApi({
      airports,
      timetables: library,
      now: () => new Date('2026-12-08T10:00:00Z'),
      newId: () => '00000000-0000-4000-8000-000000000301',
    });
    const input = ImportTimetableInput.parse({
      title: 'Lviv airport, departures',
      validFrom: '1964-12-01',
      validTo: '1965-05-14',
      layout: 'airport-board',
      origin: { city: 'Львов', ident: 'ukll' },
      lines: [
        { to: 'Киев', toIdent: 'UKKK', days: 'еж.', departs: '7-45', arrives: '9-15' },
        { to: 'Бердянск', toIdent: null, days: '2, 4, 6', departs: '8-00', arrives: '12-40' },
        { to: 'Киев', toIdent: 'UKKK', days: 'еж.', departs: '18-40', arrives: '20-10' },
      ],
    });
    const check = await api.importTimetable({ ...input, save: false });
    expect(check.timetable.lines[0]).toMatchObject({ from: 'Львов', fromIdent: 'UKLL' });
    expect(check.findings).toEqual([{ line: 1, issue: TimetableIssue.noAirport }]);
    expect(check.routes).toEqual([['UKLL', 'UKKK']]);
    expect(check.source).toBe('Lviv airport, departures (1964-12-01 – 1965-05-14)');
    expect(await library.list()).toEqual([]);

    await api.importTimetable({ ...input, save: true });
    expect((await api.listTimetables()).timetables).toEqual([
      expect.objectContaining({ title: 'Lviv airport, departures', lines: 3, routes: 1 }),
    ]);
    expect(await api.timetableTour('00000000-0000-4000-8000-000000000301')).toEqual({
      routes: [['UKLL', 'UKKK']],
      source: check.source,
    });
    await expect(api.timetableTour('00000000-0000-4000-8000-000000000999')).rejects.toThrow();
  });

  it('refuses a line with no departure city when there is no origin', async () => {
    const api = new TourApi({ airports });
    const input = ImportTimetableInput.parse({
      title: 'Advert',
      layout: 'advert',
      lines: [{ to: 'Киев', toIdent: 'UKKK' }],
    });
    await expect(api.importTimetable({ ...input, save: false })).rejects.toThrow(/line 1/i);
  });

  it('takes multi-stop flights of a system timetable, each leg a line', async () => {
    const api = new TourApi({ airports, newId: () => '00000000-0000-4000-8000-000000000302' });
    const input = ImportTimetableInput.parse({
      title: 'Aeroflot, Ukrainian directorate, summer 1965',
      layout: 'system',
      flights: [
        {
          flightNumber: '33',
          aircraft: 'Ил-18',
          days: 'еж.',
          stops: [
            { city: 'Львов', ident: 'UKLL', departs: '7-45' },
            { city: 'Киев', ident: 'UKKK', arrives: '9-15' },
          ],
        },
      ],
    });
    const check = await api.importTimetable({ ...input, save: false });
    expect(check.timetable.lines).toEqual([
      expect.objectContaining({ from: 'Львов', to: 'Киев', flightNumber: '33', aircraft: 'Ил-18' }),
    ]);
    expect(check.routes).toEqual([['UKLL', 'UKKK']]);
    await expect(
      api.importTimetable({
        ...ImportTimetableInput.parse({ title: 'Empty', layout: 'text' }),
        save: false,
      }),
    ).rejects.toThrow(/no lines/i);
  });
});
