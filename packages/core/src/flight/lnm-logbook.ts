/**
 * Little Navmap's logbook (`little_navmap_logbook.sqlite`, table
 * `logbook`) as lines of the pilot's logbook, beside X-Plane's own. Little
 * Navmap logs a flight from takeoff to landing for any simulator; only
 * X-Plane's count here. A flight X-Plane's logbook also has (same day,
 * same airports) is kept once, as X-Plane's.
 */
import type { LogbookEntry } from './xplane-logbook';

/** The columns read from a row of Little Navmap's `logbook` table. */
export interface LnmLogbookRow {
  readonly departureIdent: string | null;
  readonly destinationIdent: string | null;
  /** Real time, ISO 8601 with an offset. */
  readonly departureTime: string | null;
  readonly destinationTime: string | null;
  /** The simulator's time, ISO 8601 UTC. */
  readonly departureTimeSim: string | null;
  /** "XP12", "XP11", "MSFS24"… */
  readonly simulator: string | null;
  readonly aircraftType: string | null;
  readonly aircraftName: string | null;
  readonly registration: string | null;
}

const XPlanePrefix = 'XP';
const DayLength = 'YYYY-MM-DD'.length;
const MillisecondsPerHour = 3_600_000;
const HoursDecimals = 100;
/** An airport ident: letters and digits, as Little Navmap writes them. */
const AirportIdent = /^[A-Z0-9]{3,7}$/;
/** A place that is not an airport: Little Navmap writes its coordinates, "5038N03010E". */
const Coordinates = /^\d{4}[NS]\d{5}[EW]$/;

const airport = (text: string | null): string => {
  const ident = (text ?? '').trim().toUpperCase();
  return AirportIdent.test(ident) && !Coordinates.test(ident) ? ident : '';
};

/** X-Plane's flights of Little Navmap's logbook, in the order given (oldest first). */
export function lnmLogbookEntries(rows: readonly LnmLogbookRow[]): LogbookEntry[] {
  return rows.flatMap((row, index) => {
    if (!(row.simulator ?? '').toUpperCase().startsWith(XPlanePrefix)) return [];
    const from = airport(row.departureIdent);
    const to = airport(row.destinationIdent);
    if (from === '' && to === '') return [];
    // The simulator's day, as X-Plane's own logbook writes it.
    const date = (row.departureTimeSim ?? row.departureTime ?? '').slice(0, DayLength);
    const took = Date.parse(row.departureTime ?? '');
    const landed = Date.parse(row.destinationTime ?? '');
    const hours =
      Number.isFinite(took) && Number.isFinite(landed) && landed > took
        ? Math.round(((landed - took) / MillisecondsPerHour) * HoursDecimals) / HoursDecimals
        : 0;
    return [
      {
        date,
        from,
        to,
        landings: to === '' ? 0 : 1,
        hours,
        tailNumber: (row.registration ?? '').trim(),
        aircraftType: (row.aircraftType ?? '').trim() || (row.aircraftName ?? '').trim(),
        line: index + 1,
        source: 'littleNavmap' as const,
      },
    ];
  });
}

/**
 * X-Plane's lines and Little Navmap's that X-Plane lacks (the same day and
 * airports). X-Plane's keep their own order, the flown one; Little
 * Navmap's go in by day between them.
 */
export function mergeLogbooks(
  xplane: readonly LogbookEntry[],
  littleNavmap: readonly LogbookEntry[],
): LogbookEntry[] {
  const key = (entry: LogbookEntry) => `${entry.date} ${entry.from} ${entry.to}`;
  const known = new Set(xplane.map(key));
  const extra = littleNavmap
    .filter((entry) => !known.has(key(entry)))
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.index - b.index)
    .map(({ entry }) => entry);
  const merged: LogbookEntry[] = [];
  let next = 0;
  for (const entry of xplane) {
    while (next < extra.length && (extra[next]?.date ?? '') < entry.date) {
      merged.push(extra[next] as LogbookEntry);
      next += 1;
    }
    merged.push(entry);
  }
  return [...merged, ...extra.slice(next)];
}
