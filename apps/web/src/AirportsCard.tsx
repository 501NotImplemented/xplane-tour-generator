/**
 * The airport database in the M1 shell: how many airports it holds, a
 * button to read X-Plane's data again (after installing custom scenery),
 * and a typeahead search. The map (M2) takes over the search later.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AirportDatabaseState,
  CommonKey,
  ServerEvent,
  hasActiveFilters,
  type AirportDatabaseStatus,
  type AirportSummary,
} from '@xtour/core';
import { AirportFilters, NoFilters, toSearchFilters, type FilterState } from './AirportFilters';
import { api } from './api-client';
import { formatRunway, useLengthUnit } from './length-unit';
import type { DrawnRoute } from './map/route-layers';

/** MapLibre is most of the UI's size: load the map as its own chunk. */
const AirportMap = lazy(() => import('./map/AirportMap'));

/** Wait this long after the last keystroke before searching. */
const SearchDebounceMs = 150;

export function AirportsCard({
  events,
  route,
}: {
  events: EventSource | undefined;
  /** The generator's chosen candidate, drawn on the map. */
  route?: DrawnRoute | undefined;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<AirportDatabaseStatus>();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AirportSummary[]>([]);
  const [filterState, setFilterState] = useState<FilterState>(NoFilters);
  const filters = useMemo(() => toSearchFilters(filterState), [filterState]);
  const searching = query.trim() !== '' || hasActiveFilters(filters);
  const [selectedIdent, setSelectedIdent] = useState<string>();
  const { unit } = useLengthUnit();

  useEffect(() => {
    void api.airportDatabase().then(setStatus);
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) =>
      setStatus(JSON.parse(event.data) as AirportDatabaseStatus);
    // The server greets every (re)connection, e.g. after the application
    // restarted while this page stayed open: read the status again.
    const reconnected = () => void api.airportDatabase().then(setStatus);
    events.addEventListener(ServerEvent.airportDatabase, listener);
    events.addEventListener(ServerEvent.hello, reconnected);
    return () => {
      events.removeEventListener(ServerEvent.airportDatabase, listener);
      events.removeEventListener(ServerEvent.hello, reconnected);
    };
  }, [events]);

  // A new import changes the data: search again with the same words.
  const refreshedAt = status?.lastRefresh?.finishedAt;
  useEffect(() => {
    if (!searching) {
      setResults([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .searchAirports(query, filters, controller.signal)
        .then(setResults)
        .catch(() => undefined); // aborted by the next keystroke
    }, SearchDebounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, filters, searching, refreshedAt]);

  if (status === undefined) return null;
  const importing = status.state === AirportDatabaseState.importing;

  return (
    <section className="card">
      <h2>{t(CommonKey.airportsTitle)}</h2>
      {status.state === AirportDatabaseState.unavailable && (
        <p>{t(CommonKey.airportsUnavailable)}</p>
      )}
      {status.state !== AirportDatabaseState.unavailable && (
        <p>
          {importing
            ? status.progress
              ? t(CommonKey.airportsProgress, status.progress)
              : t(CommonKey.airportsImporting)
            : t(CommonKey.airportsCount, { count: status.airportCount })}
        </p>
      )}
      {!importing && status.lastRefresh && (
        <p className="muted">
          {t(CommonKey.airportsLastRefresh, {
            sources: status.lastRefresh.sources,
            imported: status.lastRefresh.importedSources,
            removed: status.lastRefresh.removedSources,
          })}
        </p>
      )}
      <p>
        <span className="muted">
          {status.ourAirportsDownloading
            ? t(CommonKey.airportsOurAirportsDownloading)
            : status.ourAirportsSnapshot &&
              t(CommonKey.airportsOurAirports, { date: status.ourAirportsSnapshot })}
        </span>{' '}
        <button
          type="button"
          disabled={
            importing ||
            status.ourAirportsDownloading ||
            status.state === AirportDatabaseState.unavailable
          }
          onClick={() => void api.updateOurAirports()}
        >
          {t(CommonKey.airportsOurAirportsUpdate)}
        </button>
      </p>
      {status.ourAirportsError && (
        <p className="error">
          {t(CommonKey.airportsOurAirportsFailed, { error: status.ourAirportsError })}
        </p>
      )}
      {status.lastRefresh && status.lastRefresh.failedSources.length > 0 && (
        <p className="error">
          {t(CommonKey.airportsFailedPacks, {
            packs: status.lastRefresh.failedSources.join(', '),
          })}
        </p>
      )}
      {status.state === AirportDatabaseState.failed && (
        <p className="error">{t(CommonKey.airportsFailed, { error: status.error })}</p>
      )}
      <p>
        <button
          type="button"
          disabled={importing || status.state === AirportDatabaseState.unavailable}
          onClick={() => void api.refreshAirportDatabase()}
        >
          {t(CommonKey.airportsRefresh)}
        </button>{' '}
        <span className="muted">{t(CommonKey.airportsRefreshHint)}</span>
      </p>
      <input
        type="search"
        value={query}
        placeholder={t(CommonKey.airportsSearch)}
        aria-label={t(CommonKey.airportsSearch)}
        onChange={(event) => setQuery(event.target.value)}
      />
      <AirportFilters value={filterState} onChange={setFilterState} refreshedAt={refreshedAt} />
      <Suspense fallback={<div className="map-frame map-loading" />}>
        <AirportMap
          filters={filters}
          selectedIdent={selectedIdent}
          onSelect={setSelectedIdent}
          refreshedAt={refreshedAt}
          route={route}
        />
      </Suspense>
      {searching && results.length === 0 && (
        <p className="muted">{t(CommonKey.airportsNoResults)}</p>
      )}
      <ul className="airports">
        {results.map((airport) => (
          <li
            key={airport.ident}
            className={airport.ident === selectedIdent ? 'selected' : undefined}
          >
            <button type="button" className="link" onClick={() => setSelectedIdent(airport.ident)}>
              <code>{airport.ident}</code> {airport.name}
            </button>
            {airport.iataCode && <span className="muted"> ({airport.iataCode})</span>}
            <span className="muted">
              {' · '}
              {[airport.city, airport.countryName ?? airport.countryCode]
                .filter(Boolean)
                .join(', ')}
              {airport.longestRunwayMeters !== null &&
                ` · ${formatRunway(airport.longestRunwayMeters, unit, t)}`}
            </span>
            {airport.scheduledService && (
              <span className="muted"> · {t(CommonKey.airportsScheduled)}</span>
            )}
            {airport.installedScenery && (
              <span className="installed"> · {t(CommonKey.airportsInstalled)}</span>
            )}
            {airport.closed && <span className="error"> · {t(CommonKey.airportsClosed)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
