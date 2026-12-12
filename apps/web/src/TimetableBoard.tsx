/**
 * A timetable as a departures board, read-only: a table of its flights by
 * number, airline, destination, days and times, the codes in the figures
 * face and their names on hover. The timetables that come with the app are
 * shown this way, by airport, a season to a fold; each fold's routes can be
 * planned as a tour that flies on the timetable's days and at its times.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BuiltInTimetableSource,
  CommonKey,
  TimeBasis,
  builtInAircraftName,
  parseDays,
  timetableRoutes,
  type AircraftClassId,
  type Timetable,
} from '@xtour/core';
import { api, type TimetableSummary } from './api-client';
import { AirlineTourPlanner } from './AirlineTourPlanner';
import { errorText } from './error-text';

const DaysPerWeek = 7;
/** A run of this many weekdays or more is written as a range ("Mon–Fri"). */
const RangeFrom = 3;
/** A year whose 1 January was a Monday: weekday n is n January. */
const MondayFirstYear = 2024;
const weekdayDate = (day: number): Date => new Date(Date.UTC(MondayFirstYear, 0, day));

/** The weekdays named in the language shown, short and long; 1 Monday … 7 Sunday. */
function weekdayNames(language: string): { short: string[]; long: string[] } {
  const short = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
  const long = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' });
  const days = Array.from({ length: DaysPerWeek }, (_, index) => weekdayDate(index + 1));
  return { short: days.map((day) => short.format(day)), long: days.map((day) => long.format(day)) };
}

/** The days as the board writes them: "Mon, Wed–Fri"; runs of three or more as ranges. */
export function boardDays(days: readonly number[], short: readonly string[]): string {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run !== undefined && run.at(-1) === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs
    .flatMap((run) => {
      const name = (day: number): string => short[day - 1] ?? String(day);
      const first = run[0] ?? 0;
      const last = run.at(-1) ?? first;
      return run.length >= RangeFrom ? [`${name(first)}–${name(last)}`] : run.map(name);
    })
    .join(', ');
}

/** One timetable's flights as a board. */
export function TimetableBoard({ timetable }: { readonly timetable: Timetable }) {
  const { t, i18n } = useTranslation();
  const names = useMemo(() => weekdayNames(i18n.language), [i18n.language]);
  const clock = timetable.timeBasis === TimeBasis.utc ? ` ${t(CommonKey.timetableUtc)}` : '';
  return (
    <div className="timetable-board">
      <table>
        <thead>
          <tr>
            <th>{t(CommonKey.timetableFlight)}</th>
            <th>{t(CommonKey.timetableAirline)}</th>
            <th>{t(CommonKey.timetableTo)}</th>
            <th>{t(CommonKey.timetableDays)}</th>
            <th>
              {t(CommonKey.timetableDeparts)}
              {clock}
            </th>
            <th>
              {t(CommonKey.timetableArrives)}
              {clock}
            </th>
            <th>{t(CommonKey.timetableAircraft)}</th>
          </tr>
        </thead>
        <tbody>
          {timetable.lines.map((line, index) => {
            const days = line.days === null ? null : parseDays(line.days);
            const daily = days?.length === DaysPerWeek;
            return (
              // Lines have no id; a board is never edited, so the order is fixed.
              <tr key={index}>
                <td className="figures">
                  <b>{line.flightNumber ?? '—'}</b>
                </td>
                <td>{line.remarks ?? ''}</td>
                <td>
                  {line.toIdent !== null && <span className="figures">{line.toIdent}</span>}{' '}
                  {line.to}
                </td>
                <td
                  className="figures"
                  title={days?.map((day) => names.long[day - 1]).join(', ') ?? undefined}
                >
                  {days === null
                    ? (line.days ?? '')
                    : daily
                      ? t(CommonKey.timetableDaily)
                      : boardDays(days, names.short)}
                </td>
                <td className="figures">{line.departs ?? ''}</td>
                <td className="figures">{line.arrives ?? '—'}</td>
                <td>
                  {(line.aircraft ?? '').split('/').map((code) => (
                    <span
                      key={code}
                      className="figures board-type"
                      title={builtInAircraftName(code)}
                    >
                      {code}
                    </span>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A season's fold: its board loaded when first opened, and its routes planned on request. */
function SeasonFold({
  summary,
  aircraftClass,
  onSaved,
}: {
  readonly summary: TimetableSummary;
  readonly aircraftClass: AircraftClassId;
  readonly onSaved: (grandTourId: string) => void;
}) {
  const { t } = useTranslation();
  const [timetable, setTimetable] = useState<Timetable>();
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState<string>();
  const load = () => {
    if (timetable !== undefined) return;
    api
      .timetable(summary.id)
      .then(setTimetable, (caught: unknown) => setError(errorText(caught, t)));
  };
  const routes = useMemo(
    () => (timetable === undefined ? [] : timetableRoutes(timetable.lines)),
    [timetable],
  );
  return (
    <details
      className="board-season"
      onToggle={(event) => {
        if (event.currentTarget.open) load();
      }}
    >
      <summary>
        {summary.title} <span className="muted">· {summary.lines}</span>
      </summary>
      {error !== undefined && <p className="error small">{error}</p>}
      {timetable !== undefined && (
        <>
          <TimetableBoard timetable={timetable} />
          {!planning ? (
            <button type="button" onClick={() => setPlanning(true)}>
              {t(CommonKey.timetablePlanTour)}
            </button>
          ) : (
            <AirlineTourPlanner
              routes={routes}
              hubs={summary.origin === null ? [] : [summary.origin]}
              mode="current"
              aircraftClass={aircraftClass}
              onSaved={onSaved}
              name={summary.title}
              source={`${summary.title} (${BuiltInTimetableSource.name})`}
              timetableId={summary.id}
            />
          )}
        </>
      )}
    </details>
  );
}

/** The timetables that come with the app: an airport chosen, its seasons, the latest first. */
export function BuiltInTimetableBoards({
  summaries,
  aircraftClass,
  onSaved,
}: {
  readonly summaries: readonly TimetableSummary[];
  readonly aircraftClass: AircraftClassId;
  readonly onSaved: (grandTourId: string) => void;
}) {
  const { t } = useTranslation();
  const airports = useMemo(() => {
    const byOrigin = new Map<string, { name: string; seasons: TimetableSummary[] }>();
    for (const summary of summaries) {
      if (!summary.builtIn || summary.origin === null) continue;
      const entry = byOrigin.get(summary.origin) ?? {
        // The title begins with the airport: "Lviv (UKLL) departures, …".
        name: summary.title.slice(0, summary.title.indexOf(')') + 1),
        seasons: [],
      };
      entry.seasons.push(summary);
      byOrigin.set(summary.origin, entry);
    }
    return [...byOrigin].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [summaries]);
  const [origin, setOrigin] = useState('');
  if (airports.length === 0) return null;
  const chosen = airports.find(([ident]) => ident === origin) ?? airports[0];
  return (
    <details>
      <summary>{t(CommonKey.timetableBuiltIn)}</summary>
      <p className="muted small">
        {t(CommonKey.timetableBuiltInIntro)}{' '}
        {chosen !== undefined && (
          <a href={BuiltInTimetableSource.page(chosen[0])} target="_blank" rel="noreferrer">
            {BuiltInTimetableSource.name}
          </a>
        )}
      </p>
      <p>
        <label>
          {t(CommonKey.timetableBuiltInAirport)}{' '}
          <select value={chosen?.[0] ?? ''} onChange={(event) => setOrigin(event.target.value)}>
            {airports.map(([ident, entry]) => (
              <option key={ident} value={ident}>
                {entry.name} — {t(CommonKey.timetableBuiltInCount, { count: entry.seasons.length })}
              </option>
            ))}
          </select>
        </label>
      </p>
      {chosen?.[1].seasons.map((summary) => (
        <SeasonFold
          key={summary.id}
          summary={summary}
          aircraftClass={aircraftClass}
          onSaved={onSaved}
        />
      ))}
    </details>
  );
}
