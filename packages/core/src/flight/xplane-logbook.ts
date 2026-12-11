/**
 * X-Plane's own logbook (Phase 2): `Output/logbooks/<pilot>.txt`, one line
 * per flight that X-Plane writes when a flight ends:
 *
 *     2 260307  EDFE  EDFM   1   0.6   0.0   0.0   0.0   N33QM  Wilga PZL_104
 *
 * record type, date YYMMDD, departure, arrival, landings, total hours,
 * cross-country, IFR, night hours, tail number, aircraft type (rest of the
 * line). The file starts with "I" and "1 Version" and ends with "99".
 *
 * The logbook knows no times of day and no track, so a leg it shows is
 * Matched, never Verified (plan, section 11, "Evidence levels").
 */
import { DiversionCredit } from '../tour/tour.constants';
import type { Tour } from '../tour/tour-types';
import type { FlightSummary, LegProgress } from './flight-types';
import { Evidence, LegOutcome } from './flight.constants';
import { effectiveDiversion } from './leg-rules';
import { legResults, recordLegResult } from './leg-validation';

const FlightRecordType = '2';
/** Record type, date, from, to, landings, hours, cross-country, IFR, night, tail. */
const FixedFields = 10;
const Century = 2000;
/** YYMMDD */
const LogbookDate = /^(\d{2})(\d{2})(\d{2})$/;
const IsoDateLength = 'YYYY-MM-DD'.length;

export interface LogbookEntry {
  /** UTC day of the flight, "2026-03-07" (X-Plane writes the sim's date). */
  readonly date: string;
  readonly from: string;
  readonly to: string;
  readonly landings: number;
  readonly hours: number;
  readonly tailNumber: string;
  readonly aircraftType: string;
  /** Line number in the file, 1-based: entries in file order are in flown order. */
  readonly line: number;
  /** Where it was read: absent, X-Plane's logbook; or Little Navmap's. */
  readonly source?: 'littleNavmap' | undefined;
}

const ident = (text: string): string => text.trim().toUpperCase();

/** The flights of one logbook file; lines it cannot read are skipped. */
export function parseXPlaneLogbook(text: string): LogbookEntry[] {
  const entries: LogbookEntry[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const fields = raw.trim().split(/\s+/);
    if (fields[0] !== FlightRecordType || fields.length < FixedFields) return;
    const [, date = '', from = '', to = '', landings = '', hours = ''] = fields;
    const [, yy, mm, dd] = LogbookDate.exec(date) ?? [];
    if (yy === undefined || mm === undefined || dd === undefined) return;
    const iso = `${Century + Number(yy)}-${mm}-${dd}`;
    const landingCount = Number(landings);
    const hourCount = Number(hours);
    if (!Number.isFinite(landingCount) || !Number.isFinite(hourCount)) return;
    entries.push({
      date: iso,
      from: ident(from),
      to: ident(to),
      landings: landingCount,
      hours: hourCount,
      tailNumber: fields[FixedFields - 1] ?? '',
      aircraftType: fields.slice(FixedFields).join(' '),
      line: index + 1,
    });
  });
  return entries;
}

export const LandingSource = {
  logbook: 'logbook',
  recorder: 'recorder',
} as const;
export type LandingSource = (typeof LandingSource)[keyof typeof LandingSource];

export interface LastLanding {
  readonly ident: string;
  /** Day ("2026-03-07", logbook) or ISO time (recorder). */
  readonly at: string;
  readonly source: LandingSource;
}

/** Airports flown from or landed at, from the logbook and the recorded flights. */
export function visitedAirports(
  entries: readonly LogbookEntry[],
  flights: readonly Pick<FlightSummary, 'departure' | 'arrival'>[],
): string[] {
  const visited = new Set<string>();
  for (const entry of entries) {
    if (entry.from !== '') visited.add(entry.from);
    if (entry.landings > 0 && entry.to !== '') visited.add(entry.to);
  }
  for (const flight of flights) {
    if (flight.departure !== null) visited.add(ident(flight.departure));
    if (flight.arrival !== null) visited.add(ident(flight.arrival));
  }
  return [...visited].sort();
}

/**
 * Airport pairs flown, departure to landing, from the logbook and the
 * recorded flights; a flight back to where it left is not a route.
 */
export function flownRoutes(
  entries: readonly LogbookEntry[],
  flights: readonly Pick<FlightSummary, 'departure' | 'arrival'>[],
): [string, string][] {
  const pairs: [string, string][] = [];
  for (const entry of entries) {
    if (entry.landings > 0 && entry.from !== '' && entry.to !== '') {
      pairs.push([ident(entry.from), ident(entry.to)]);
    }
  }
  for (const flight of flights) {
    if (flight.departure !== null && flight.arrival !== null) {
      pairs.push([ident(flight.departure), ident(flight.arrival)]);
    }
  }
  return pairs.filter(([from, to]) => from !== to);
}

/**
 * Where the pilot last landed. The logbook knows only the day; on the same
 * day its last line wins, because X-Plane writes a line for recorded flights
 * too, after they end.
 */
export function lastLanding(
  entries: readonly LogbookEntry[],
  flights: readonly Pick<FlightSummary, 'arrival' | 'endedAt'>[],
): LastLanding | null {
  const logbook = [...entries].reverse().find((entry) => entry.landings > 0 && entry.to !== '');
  const recorded = [...flights]
    .filter((flight) => flight.arrival !== null)
    .sort((a, b) => b.endedAt.localeCompare(a.endedAt))[0];
  const fromLogbook: LastLanding | null =
    logbook === undefined
      ? null
      : { ident: logbook.to, at: logbook.date, source: LandingSource.logbook };
  const fromRecorder: LastLanding | null =
    recorded?.arrival == null
      ? null
      : { ident: ident(recorded.arrival), at: recorded.endedAt, source: LandingSource.recorder };
  if (fromLogbook === null) return fromRecorder;
  if (fromRecorder === null) return fromLogbook;
  return fromRecorder.at.slice(0, IsoDateLength) > fromLogbook.at ? fromRecorder : fromLogbook;
}

const entryKey = (from: string, to: string): string => `${from}>${to}`;

/**
 * The tour with its open legs matched to logbook lines (Evidence "matched").
 * Only lines dated on or after the day the tour was started count, only legs
 * with no result at all are filled (a recorder's result, even a failure,
 * stays), and each line is used once: a leg already matched uses up the
 * earliest line of its airports.
 *
 * A leg with no line of its own airports is matched to a landing at one of
 * its alternates, as a diversion, when the tour allows diversions and
 * gives them credit; one the author wants flown again stays open. Lines to
 * the destination are taken first, for every leg, then diversions.
 */
export function matchLogbook(tour: Tour, entries: readonly LogbookEntry[], now: Date): Tour {
  const startedDay = (tour.progress.startedAt ?? tour.createdAt).slice(0, IsoDateLength);
  const available = new Map<string, LogbookEntry[]>();
  for (const entry of entries) {
    if (entry.landings <= 0 || entry.date < startedDay) continue;
    const key = entryKey(entry.from, entry.to);
    available.set(key, [...(available.get(key) ?? []), entry]);
  }
  const results = legResults(tour);
  for (const result of results) {
    if (result.evidence !== Evidence.matched) continue;
    const landedAt = result.diversionTo ?? ident(result.to);
    available.get(entryKey(ident(result.from), landedAt))?.shift();
  }
  const withResult = new Set(results.map((result) => result.index));
  let updated = tour;
  const record = (index: number, entry: LogbookEntry, diversionTo: string | null): void => {
    const leg = tour.legs[index];
    if (leg === undefined) return;
    withResult.add(index);
    const progress: LegProgress = {
      index,
      from: leg.from,
      to: leg.to,
      outcome: diversionTo === null ? LegOutcome.completed : LegOutcome.diversion,
      evidence: Evidence.matched,
      diversionTo,
      flightId: null,
      at: `${entry.date}T00:00:00.000Z`,
    };
    updated = recordLegResult(updated, progress, now);
  };
  tour.legs.forEach((leg, index) => {
    if (withResult.has(index)) return;
    const entry = available.get(entryKey(ident(leg.from), ident(leg.to)))?.shift();
    if (entry !== undefined) record(index, entry, null);
  });
  tour.legs.forEach((leg, index) => {
    if (withResult.has(index) || leg.alternates.length === 0) return;
    const rule = effectiveDiversion(tour, index);
    if (!rule.allowed || rule.credit === DiversionCredit.refly) return;
    for (const alternate of leg.alternates) {
      const entry = available.get(entryKey(ident(leg.from), alternate.ident))?.shift();
      if (entry === undefined) continue;
      record(index, entry, alternate.ident);
      return;
    }
  });
  return updated;
}

/** What the pilot has flown: GET /api/pilot/history. */
export interface PilotHistory {
  /** Idents, sorted. */
  readonly visited: readonly string[];
  readonly lastLanding: LastLanding | null;
  /** Flight lines read from X-Plane's logbooks; 0 when none were found. */
  readonly logbookFlights: number;
  /** Airport pairs flown, departure to landing (airline route progress). */
  readonly flown?: readonly (readonly [string, string])[];
}
