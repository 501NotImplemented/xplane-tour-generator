import { describe, expect, it } from 'vitest';
import { pilotStatistics, type StatisticsAirport } from '../pilot-statistics';
import type { LogbookEntry } from '../xplane-logbook';

const airports: Record<string, StatisticsAirport> = {
  UKKK: { latitude: 50.401, longitude: 30.449, isoCountry: 'UA', isoRegion: 'UA-32' },
  UKLL: { latitude: 49.812, longitude: 23.956, isoCountry: 'UA', isoRegion: 'UA-46' },
  EPRZ: { latitude: 50.11, longitude: 22.019, isoCountry: 'PL', isoRegion: 'PL-RZ' },
};

const entry = (
  date: string,
  from: string,
  to: string,
  hours: number,
  aircraftType = 'Cessna 172SP',
  landings = 1,
): LogbookEntry => ({ date, from, to, landings, hours, tailNumber: 'N1', aircraftType, line: 1 });

describe('pilot statistics', () => {
  it('adds up the logbook and the recorded flights the logbook lacks', () => {
    const statistics = pilotStatistics(
      [
        entry('2026-03-07', 'UKKK', 'UKLL', 2.5),
        entry('2026-03-08', 'UKLL', 'EPRZ', 1.0, 'Piper PA-28'),
        entry('2027-01-02', 'EPRZ', 'EPRZ', 0.5, 'Piper PA-28', 3),
      ],
      [
        // The same flight as the logbook's first line: not counted twice.
        {
          startedAt: '2026-03-07T08:00:00Z',
          aircraft: 'C172',
          departure: 'UKKK',
          arrival: 'UKLL',
          distanceNm: 260,
          airborneSeconds: 9000,
        },
        // Only recorded.
        {
          startedAt: '2027-01-05T08:00:00Z',
          aircraft: 'C172',
          departure: 'EPRZ',
          arrival: 'UKLL',
          distanceNm: 90,
          airborneSeconds: 3600,
        },
      ],
      (ident) => airports[ident],
    );
    expect(statistics).toMatchObject({
      flights: 4,
      hours: 5,
      landings: 6,
      airports: 3,
      countries: [
        { code: 'UA', airports: 2 },
        { code: 'PL', airports: 1 },
      ],
      regions: 3,
      byYear: [
        { name: '2026', flights: 2, hours: 3.5 },
        { name: '2027', flights: 2, hours: 1.5 },
      ],
      longest: { from: 'UKKK', to: 'UKLL' },
      since: '2026-03-07',
      sources: { logbook: 3, recorded: 1 },
    });
    expect(statistics.places.map((place) => place.ident)).toEqual(['EPRZ', 'UKKK', 'UKLL']);
    expect(statistics.routes).toEqual([
      ['UKKK', 'UKLL'],
      ['UKLL', 'EPRZ'],
    ]);
    expect(statistics.byAircraft.map((group) => group.name)).toEqual([
      'Cessna 172SP',
      'Piper PA-28',
      'C172',
    ]);
    expect(statistics.longest?.distanceNm).toBeGreaterThan(250);
    expect(statistics.distanceNm).toBeGreaterThan(statistics.longest?.distanceNm ?? 0);
  });

  it('stamps the passport with each country first landed in', () => {
    const { passport } = pilotStatistics(
      [
        entry('2026-03-08', 'UKLL', 'EPRZ', 1.0),
        entry('2026-03-07', 'UKKK', 'UKLL', 2.5),
        entry('2026-03-09', 'EPRZ', 'EPRZ', 0.5, 'Piper PA-28', 3),
        // Took off and never landed: no stamp.
        entry('2026-03-10', 'EPRZ', 'UKKK', 1.0, 'Piper PA-28', 0),
      ],
      [],
      (ident) => airports[ident],
    );
    expect(passport).toEqual([
      { country: 'UA', day: '2026-03-07', airport: 'UKLL', landings: 1, airports: 1 },
      { country: 'PL', day: '2026-03-08', airport: 'EPRZ', landings: 4, airports: 1 },
    ]);
  });

  it('is empty without flights', () => {
    expect(pilotStatistics([], [], () => undefined)).toMatchObject({
      flights: 0,
      hours: 0,
      airports: 0,
      longest: null,
      since: null,
    });
  });
});
