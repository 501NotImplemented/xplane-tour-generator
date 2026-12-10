/**
 * One list of the pilot's flights: those this application recorded and
 * the lines of X-Plane's own logbook. A recorded flight that X-Plane also
 * logged is one row, marked with both sources.
 */
import type { FlightSummary, LogbookEntry } from '@xtour/core';
import {
  DayLength,
  LineDigits,
  MatchDays,
  MillisecondsPerDay,
  SecondsPerHour,
} from './logbook.constants';

export const LogbookSource = {
  recorded: 'recorded',
  xplane: 'xplane',
  both: 'both',
} as const;
export type LogbookSource = (typeof LogbookSource)[keyof typeof LogbookSource];

/** Which rows the list shows. */
export const LogbookFilter = {
  all: 'all',
  recorded: 'recorded',
  xplane: 'xplane',
} as const;
export type LogbookFilter = (typeof LogbookFilter)[keyof typeof LogbookFilter];

export interface LogbookRow {
  readonly key: string;
  readonly source: LogbookSource;
  /** "2026-03-07": the recorded flight's UTC day, or the day X-Plane wrote. */
  readonly day: string;
  readonly flight?: FlightSummary;
  readonly entry?: LogbookEntry;
}

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / MillisecondsPerDay;

/** The X-Plane line of the same flight: same airports, a day either side, nearest first. */
function matchingEntry(
  flight: FlightSummary,
  entries: readonly LogbookEntry[],
  used: ReadonlySet<LogbookEntry>,
): LogbookEntry | undefined {
  if (flight.departure === null || flight.arrival === null) return undefined;
  const day = dayNumber(flight.startedAt.slice(0, DayLength));
  let best: LogbookEntry | undefined;
  let bestGap = Infinity;
  for (const entry of entries) {
    if (used.has(entry) || entry.from !== flight.departure || entry.to !== flight.arrival) continue;
    const gap = Math.abs(dayNumber(entry.date) - day);
    if (gap <= MatchDays && gap < bestGap) {
      best = entry;
      bestGap = gap;
    }
  }
  return best;
}

/** Newest first; on one day the recorded flights before X-Plane's later lines. */
export function mergeLogbook(
  flights: readonly FlightSummary[],
  entries: readonly LogbookEntry[],
): LogbookRow[] {
  const used = new Set<LogbookEntry>();
  const rows: LogbookRow[] = flights.map((flight) => {
    const entry = matchingEntry(flight, entries, used);
    if (entry !== undefined) used.add(entry);
    return {
      key: `flight-${flight.id}`,
      source: entry === undefined ? LogbookSource.recorded : LogbookSource.both,
      day: flight.startedAt.slice(0, DayLength),
      flight,
      ...(entry === undefined ? {} : { entry }),
    };
  });
  // Lines of two logbooks (X-Plane's, Little Navmap's) share numbers: their place in the list does not.
  const place = new Map(entries.map((entry, index) => [entry, index]));
  for (const entry of entries)
    if (!used.has(entry))
      rows.push({
        key: `logbook-${place.get(entry) ?? entry.line}`,
        source: LogbookSource.xplane,
        day: entry.date,
        entry,
      });
  const order = (row: LogbookRow): string =>
    // '!' sorts before the 'T' of a recorded time: X-Plane's lines come after.
    row.flight?.startedAt ??
    `${row.day}!${String(row.entry === undefined ? 0 : (place.get(row.entry) ?? 0)).padStart(LineDigits, '0')}`;
  return rows.sort((a, b) =>
    a.day === b.day ? order(b).localeCompare(order(a)) : b.day.localeCompare(a.day),
  );
}

/** The rows a filter keeps: a row of both sources stays under either. */
export function filterLogbook(rows: readonly LogbookRow[], filter: LogbookFilter): LogbookRow[] {
  if (filter === LogbookFilter.all) return [...rows];
  return rows.filter(
    (row) => row.source === LogbookSource.both || (row.source as string) === (filter as string),
  );
}

/** A row as X-Plane would log it, for the totals: X-Plane's own figures where it has them. */
export function asLogbookEntry(row: LogbookRow): LogbookEntry {
  if (row.entry !== undefined) return row.entry;
  const flight = row.flight;
  return {
    date: row.day,
    from: flight?.departure ?? '',
    to: flight?.arrival ?? '',
    landings: flight?.arrival === null || flight === undefined ? 0 : 1,
    hours: (flight?.airborneSeconds ?? 0) / SecondsPerHour,
    tailNumber: '',
    aircraftType: flight?.aircraft ?? '',
    line: 0,
  };
}
