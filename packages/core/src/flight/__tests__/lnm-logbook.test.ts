import { describe, expect, it } from 'vitest';
import { lnmLogbookEntries, mergeLogbooks, type LnmLogbookRow } from '../lnm-logbook';
import type { LogbookEntry } from '../xplane-logbook';

const row = (overrides: Partial<LnmLogbookRow>): LnmLogbookRow => ({
  departureIdent: 'UKKM',
  destinationIdent: 'UKKV',
  departureTime: '2026-12-06T19:00:00.000+02:00',
  destinationTime: '2026-12-06T19:45:00.000+02:00',
  departureTimeSim: '2026-12-06T13:00:00.000Z',
  simulator: 'XP12',
  aircraftType: 'AN28',
  aircraftName: 'Antonov An-28',
  registration: 'UR-28',
  ...overrides,
});

const entry = (date: string, from: string, to: string, line: number): LogbookEntry => ({
  date,
  from,
  to,
  landings: 1,
  hours: 1,
  tailNumber: 'N1',
  aircraftType: 'C172',
  line,
});

describe("Little Navmap's logbook", () => {
  it("reads X-Plane's flights: the simulator's day, the real hours, no coordinates", () => {
    expect(
      lnmLogbookEntries([
        row({}),
        row({ simulator: 'MSFS24' }),
        row({ departureIdent: '5038N03010E', destinationIdent: '' }),
        row({ departureIdent: '5038N03010E', destinationIdent: 'ukkm' }),
      ]),
    ).toEqual([
      {
        date: '2026-12-06',
        from: 'UKKM',
        to: 'UKKV',
        landings: 1,
        hours: 0.75,
        tailNumber: 'UR-28',
        aircraftType: 'AN28',
        line: 1,
        source: 'littleNavmap',
      },
      expect.objectContaining({ from: '', to: 'UKKM', landings: 1, line: 4 }),
    ]);
  });

  it("keeps X-Plane's line of the same flight and puts the rest in by day", () => {
    const xplane = [entry('2026-12-01', 'A', 'B', 1), entry('2026-12-05', 'B', 'C', 2)];
    const lnm = [
      { ...entry('2026-12-05', 'B', 'C', 1), source: 'littleNavmap' as const },
      { ...entry('2026-12-03', 'B', 'B', 2), source: 'littleNavmap' as const },
      { ...entry('2026-12-09', 'C', 'D', 3), source: 'littleNavmap' as const },
    ];
    expect(mergeLogbooks(xplane, lnm).map((line) => `${line.date} ${line.source ?? 'xp'}`)).toEqual(
      ['2026-12-01 xp', '2026-12-03 littleNavmap', '2026-12-05 xp', '2026-12-09 littleNavmap'],
    );
  });
});
