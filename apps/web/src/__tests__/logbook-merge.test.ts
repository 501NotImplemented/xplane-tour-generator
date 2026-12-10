import { describe, expect, it } from 'vitest';
import { FlightEndReason, type FlightSummary, type LogbookEntry } from '@xtour/core';
import {
  LogbookFilter,
  LogbookSource,
  asLogbookEntry,
  filterLogbook,
  mergeLogbook,
} from '../logbook-merge';

const flight = (id: string, startedAt: string, from: string, to: string | null): FlightSummary => ({
  id,
  startedAt,
  endedAt: startedAt,
  endReason: FlightEndReason.fullStop,
  aircraft: 'C172',
  departure: from,
  arrival: to,
  distanceNm: 20,
  airborneSeconds: 5400,
  validation: null,
});

const entry = (line: number, date: string, from: string, to: string): LogbookEntry => ({
  date,
  from,
  to,
  landings: 1,
  hours: 1.4,
  tailNumber: 'N172SP',
  aircraftType: 'C172',
  line,
});

describe('mergeLogbook', () => {
  it('makes a flight X-Plane also logged one row of both sources', () => {
    const rows = mergeLogbook(
      [flight('a', '2026-03-07T10:00:00Z', 'UKKK', 'UKKM')],
      [entry(3, '2026-03-07', 'UKKK', 'UKKM')],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.source).toBe(LogbookSource.both);
    expect(rows[0]?.entry?.line).toBe(3);
  });

  it('matches a line a day off, as X-Plane writes the sim date', () => {
    const rows = mergeLogbook(
      [flight('a', '2026-03-07T23:30:00Z', 'UKKK', 'UKKM')],
      [entry(3, '2026-03-08', 'UKKK', 'UKKM')],
    );
    expect(rows.map((row) => row.source)).toEqual([LogbookSource.both]);
  });

  it('keeps apart flights of other airports or days', () => {
    const rows = mergeLogbook(
      [flight('a', '2026-03-07T10:00:00Z', 'UKKK', 'UKKM')],
      [entry(3, '2026-03-07', 'UKKK', 'UKBB'), entry(4, '2026-03-12', 'UKKK', 'UKKM')],
    );
    expect(rows.map((row) => row.source)).toEqual([
      LogbookSource.xplane,
      LogbookSource.recorded,
      LogbookSource.xplane,
    ]);
  });

  it('pairs each X-Plane line once', () => {
    const rows = mergeLogbook(
      [
        flight('b', '2026-03-07T14:00:00Z', 'UKKK', 'UKKM'),
        flight('a', '2026-03-07T10:00:00Z', 'UKKK', 'UKKM'),
      ],
      [entry(3, '2026-03-07', 'UKKK', 'UKKM')],
    );
    expect(rows.map((row) => row.source)).toEqual([LogbookSource.both, LogbookSource.recorded]);
  });

  it('lists newest first, recorded flights before X-Plane lines of the day', () => {
    const rows = mergeLogbook(
      [flight('a', '2026-03-07T10:00:00Z', 'UKKK', null)],
      [entry(1, '2026-03-01', 'UKLL', 'UKLI'), entry(2, '2026-03-07', 'UKLL', 'UKLI')],
    );
    expect(rows.map((row) => row.key)).toEqual(['flight-a', 'logbook-1', 'logbook-0']);
  });
});

describe('filterLogbook', () => {
  const rows = mergeLogbook(
    [
      flight('a', '2026-03-07T10:00:00Z', 'UKKK', 'UKKM'),
      flight('b', '2026-03-06T10:00:00Z', 'UKKK', null),
    ],
    [entry(3, '2026-03-07', 'UKKK', 'UKKM'), entry(4, '2026-03-01', 'UKLL', 'UKLI')],
  );

  it('keeps a row of both sources under either', () => {
    expect(filterLogbook(rows, LogbookFilter.recorded).map((row) => row.key)).toEqual([
      'flight-a',
      'flight-b',
    ]);
    expect(filterLogbook(rows, LogbookFilter.xplane).map((row) => row.key)).toEqual([
      'flight-a',
      'logbook-1',
    ]);
    expect(filterLogbook(rows, LogbookFilter.all)).toHaveLength(3);
  });
});

describe('asLogbookEntry', () => {
  it("takes X-Plane's figures where it logged the flight", () => {
    const [row] = mergeLogbook(
      [flight('a', '2026-03-07T10:00:00Z', 'UKKK', 'UKKM')],
      [entry(3, '2026-03-07', 'UKKK', 'UKKM')],
    );
    if (row === undefined) throw new Error('no row');
    expect(asLogbookEntry(row).hours).toBe(1.4);
  });

  it('counts a recorded flight by its airborne time and landing', () => {
    const [row] = mergeLogbook([flight('a', '2026-03-07T10:00:00Z', 'UKKK', null)], []);
    if (row === undefined) throw new Error('no row');
    expect(asLogbookEntry(row)).toMatchObject({ hours: 1.5, landings: 0, from: 'UKKK' });
  });
});
