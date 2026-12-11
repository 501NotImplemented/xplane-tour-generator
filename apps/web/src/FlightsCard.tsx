/**
 * The Logbook's Flights page: one list of every flight, newest first.
 * Flights this application recorded (M7) and lines of X-Plane's own
 * logbook sit together, each marked with where it came from; the totals
 * stay on top. Opening a recorded flight lists every rule its leg was
 * checked against and draws its track on the map, with the parts that
 * broke a rule in red.
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  RuleOutcome,
  type FlightRecord,
  type FlightSummary,
  type LogbookEntry,
  type ReplayPoint,
  type TrackSegment,
  badgesOfFlight,
  LandingStarRange,
  type BadgeState,
} from '@xtour/core';
import { api } from './api-client';
import { BadgeMedal } from './BadgesCard';
import { FlightFidelity } from './FlightFidelity';
import { FlightReplay } from './FlightReplay';
import { FlightShare } from './share/FlightCardImage';
import { flightLegText, flightText, ruleText } from './flight-view';
import { logbookTotals } from './logbook-totals';
import {
  LogbookFilter,
  LogbookSource,
  asLogbookEntry,
  filterLogbook,
  mergeLogbook,
  type LogbookRow,
} from './logbook-merge';
import { LogbookPageSize } from './logbook.constants';

const HoursDigits = 1;

const SourceKeys: Record<LogbookSource, CommonKey> = {
  [LogbookSource.recorded]: CommonKey.logbookSourceRecorded,
  [LogbookSource.xplane]: CommonKey.logbookSourceXplane,
  [LogbookSource.both]: CommonKey.logbookSourceBoth,
};

const FilterKeys: Record<LogbookFilter, CommonKey> = {
  [LogbookFilter.all]: CommonKey.logbookFilterAll,
  [LogbookFilter.recorded]: CommonKey.logbookFilterRecorded,
  [LogbookFilter.xplane]: CommonKey.logbookFilterXplane,
};

export interface FlightsCardProps {
  readonly lastFlightId: string | undefined;
  /** The flight opened in the list, to draw on the map; undefined when none is. */
  readonly onOpen: (flight: FlightRecord | undefined) => void;
  /** The opened flight's replay position, for the map. */
  readonly onReplay: (point: ReplayPoint | undefined) => void;
  /** The opened flight's stretches far off its route, for the map. */
  readonly onOffRoute: (segments: readonly TrackSegment[]) => void;
}

export function FlightsCard({ lastFlightId, onOpen, onReplay, onOffRoute }: FlightsCardProps) {
  const { t, i18n } = useTranslation();
  const [flights, setFlights] = useState<FlightSummary[]>();
  const [entries, setEntries] = useState<readonly LogbookEntry[]>();
  const [filter, setFilter] = useState<LogbookFilter>(LogbookFilter.all);
  const [shown, setShown] = useState(LogbookPageSize);
  const [open, setOpenFlight] = useState<FlightRecord>();
  const setOpen = (flight: FlightRecord | undefined) => {
    setOpenFlight(flight);
    onOpen(flight);
  };
  const [error, setError] = useState<string>();
  const [badges, setBadges] = useState<readonly BadgeState[]>([]);

  useEffect(() => {
    // The badges each recorded flight earned; the logbook shows without them.
    api.badges().then(
      (answer) => setBadges(answer.badges),
      () => setBadges([]),
    );
    api.flights().then(setFlights, (failure: unknown) => setError(String(failure)));
    // X-Plane's logbook may be missing or unread: the recorded flights still show.
    api.pilotLogbook().then(
      (answer) => setEntries(answer.entries),
      () => setEntries([]),
    );
  }, [lastFlightId]);

  const rows = useMemo(
    () => (flights === undefined || entries === undefined ? [] : mergeLogbook(flights, entries)),
    [flights, entries],
  );
  const totals = useMemo(() => logbookTotals(rows.map(asLogbookEntry)), [rows]);
  const listed = useMemo(() => filterLogbook(rows, filter), [rows, filter]);
  const number = (value: number) => value.toLocaleString(i18n.language);

  if (flights === undefined || entries === undefined)
    return error === undefined ? null : <p className="error">{error}</p>;

  const toggle = (flight: FlightSummary) =>
    open?.id === flight.id
      ? setOpen(undefined)
      : void api.flight(flight.id).then(setOpen, (failure: unknown) => setError(String(failure)));

  return (
    <section className="card flights">
      <h2>{t(CommonKey.logbookFlights)}</h2>
      {rows.length === 0 ? (
        <p className="muted">{t(CommonKey.logbookEmpty)}</p>
      ) : (
        <>
          <dl className="statistics-totals">
            <Total label={t(CommonKey.statisticsFlights)} value={number(totals.flights)} />
            <Total label={t(CommonKey.statisticsHours)} value={number(totals.hours)} />
            <Total label={t(CommonKey.statisticsLandings)} value={number(totals.landings)} />
            <Total label={t(CommonKey.statisticsAirports)} value={number(totals.airports)} />
            <Total label={t(CommonKey.logbookXplaneAircraft)} value={number(totals.aircraft)} />
          </dl>
          <p className="muted small">
            {totals.since !== undefined &&
              `${t(CommonKey.statisticsSince, { date: totals.since })} `}
            {totals.latest !== undefined &&
              `${t(CommonKey.logbookXplaneLatest, { date: totals.latest })}`}
          </p>
          <div className="segmented" role="group" aria-label={t(CommonKey.logbookFilter)}>
            {Object.values(LogbookFilter).map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={filter === choice}
                onClick={() => {
                  setFilter(choice);
                  setShown(LogbookPageSize);
                }}
              >
                {t(FilterKeys[choice])}
              </button>
            ))}
          </div>
          <p className="muted small">{t(CommonKey.logbookSourceHint)}</p>
        </>
      )}
      {entries.length === 0 && flights.length > 0 && (
        <p className="muted small">{t(CommonKey.logbookXplaneNone)}</p>
      )}
      <ul className="flight-list">
        {listed.slice(0, shown).map((row) => (
          <li key={row.key}>
            {row.entry?.source === 'littleNavmap' && row.flight === undefined ? (
              <span className="source-mark little-navmap">{t(CommonKey.logbookSourceLnm)}</span>
            ) : (
              <span className={`source-mark ${row.source}`}>{t(SourceKeys[row.source])}</span>
            )}
            {row.flight === undefined ? (
              row.entry !== undefined && <XPlaneLine entry={row.entry} />
            ) : (
              <RecordedFlight
                row={row}
                flight={row.flight}
                open={open?.id === row.flight.id ? open : undefined}
                badges={badgesOfFlight(badges, row.flight.id)}
                onToggle={toggle}
                onReplay={onReplay}
                onOffRoute={onOffRoute}
              />
            )}
          </li>
        ))}
      </ul>
      {listed.length > shown && (
        <p>
          <button type="button" onClick={() => setShown((count) => count + LogbookPageSize)}>
            {t(CommonKey.logbookXplaneMore, {
              count: Math.min(LogbookPageSize, listed.length - shown),
            })}
          </button>
        </p>
      )}
      {error !== undefined && <p className="error">{error}</p>}
    </section>
  );
}

function RecordedFlight({
  row,
  flight,
  open,
  badges,
  onToggle,
  onReplay,
  onOffRoute,
}: {
  readonly row: LogbookRow;
  readonly flight: FlightSummary;
  readonly open: FlightRecord | undefined;
  readonly badges: readonly BadgeState[];
  readonly onToggle: (flight: FlightSummary) => void;
  readonly onReplay: (point: ReplayPoint | undefined) => void;
  readonly onOffRoute: (segments: readonly TrackSegment[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <button
        type="button"
        className="link"
        aria-expanded={open !== undefined}
        onClick={() => onToggle(flight)}
      >
        {flightText(flight, t)}
      </button>
      {flight.landingStars !== undefined && flight.landingStars !== null && (
        <LandingStarsMark stars={flight.landingStars} />
      )}
      {row.entry?.tailNumber !== undefined && row.entry.tailNumber !== '' && (
        <span className="muted"> · {row.entry.tailNumber}</span>
      )}
      <div
        className={flight.validation === null ? 'muted' : `leg-result ${flight.validation.outcome}`}
      >
        {flightLegText(flight, t)}
      </div>
      {badges.length > 0 && (
        <ul className="flight-badges" aria-label={t(CommonKey.logbookBadges)}>
          {badges.map((badge) => {
            const name = t(`badges.${badge.id}.name`);
            const label =
              badge.levels > 1 ? t(CommonKey.badgesLevelLine, { name, level: badge.level }) : name;
            return (
              <li key={`${badge.id}:${badge.level}`} title={t(`badges.${badge.id}.text`)}>
                <BadgeMedal badge={badge} label={label} />
                <span className="small">{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      {open !== undefined && <FlightReplay flight={open} onPoint={onReplay} />}
      {open !== undefined && <FlightFidelity flight={open} onOffRoute={onOffRoute} />}
      {open !== undefined && open.track.length > 1 && (
        <FlightShare flight={open} summary={flight} badges={badges} />
      )}
      {open?.validation !== undefined && open.validation !== null && (
        <ul className="rules">
          {open.validation.rules.map((rule) => (
            <li
              key={rule.rule}
              className={rule.outcome === RuleOutcome.fail ? 'rule-failed' : undefined}
            >
              {ruleText(rule, t)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A line of X-Plane's logbook as X-Plane wrote it: no track to open. */
function XPlaneLine({ entry }: { readonly entry: LogbookEntry }) {
  const { t } = useTranslation();
  const aircraft = [entry.aircraftType, entry.tailNumber].filter((part) => part !== '').join(' ');
  return (
    <span>
      {entry.date} · <code>{entry.from}</code> → <code>{entry.to}</code> ·{' '}
      {t(CommonKey.logbookXplaneHours, { hours: entry.hours.toFixed(HoursDigits) })} ·{' '}
      <span className="muted">
        {t(CommonKey.logbookXplaneLandings, { count: entry.landings })}
        {aircraft !== '' && ` · ${aircraft}`}
      </span>
    </span>
  );
}

function Total({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div>
      <dt className="muted">{label}</dt>
      <dd className="figure">{value}</dd>
    </div>
  );
}

const FilledStar = '★';
const EmptyStar = '☆';

/** The last landing's stars, 1 to 5, from the sink rate, G and bounces. */
function LandingStarsMark({ stars }: { readonly stars: number }) {
  const { t } = useTranslation();
  const label = t(CommonKey.logbookLandingStars, { stars, max: LandingStarRange.max });
  return (
    <span className="landing-stars" title={label} aria-label={label}>
      {' '}
      {FilledStar.repeat(stars)}
      {EmptyStar.repeat(LandingStarRange.max - stars)}
    </span>
  );
}
