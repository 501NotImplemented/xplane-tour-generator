/**
 * The Airports section: the state of the airport database, reading X-Plane's
 * data again, OurAirports updates, and search with filters. The filters also
 * decide which airports the map shows; a found airport is selected on the map.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AirportDatabaseState,
  CommonKey,
  hasActiveFilters,
  type AirportDatabaseStatus,
  type AirportSearchFilters,
  type AirportSummary,
} from '@xtour/core';
import { AirportFilters, type FilterState } from './AirportFilters';
import { api } from './api-client';
import { useSceneryFolders } from './scenery-folders';
import { toInstallLines } from './scenery-folders-view';
import { formatRunway, useLengthUnit } from './length-unit';

/** Wait this long after the last keystroke before searching. */
const SearchDebounceMs = 150;

export function AirportsCard({
  status,
  filterState,
  filters,
  onFilterState,
  selectedIdent,
  onSelect,
}: {
  status: AirportDatabaseStatus | undefined;
  filterState: FilterState;
  filters: AirportSearchFilters;
  onFilterState: (state: FilterState) => void;
  selectedIdent: string | undefined;
  onSelect: (ident: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AirportSummary[]>([]);
  const searching = query.trim() !== '' || hasActiveFilters(filters);
  const { unit } = useLengthUnit();
  const { version: foldersVersion } = useSceneryFolders();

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
  }, [query, filters, searching, refreshedAt, foldersVersion]);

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
      <AirportFilters value={filterState} onChange={onFilterState} refreshedAt={refreshedAt} />
      {searching && results.length === 0 && (
        <p className="muted">{t(CommonKey.airportsNoResults)}</p>
      )}
      <ul className="airports">
        {results.map((airport) => (
          <li
            key={airport.ident}
            className={airport.ident === selectedIdent ? 'selected' : undefined}
          >
            <button type="button" className="link" onClick={() => onSelect(airport.ident)}>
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
            {toInstallLines(airport, t).map((line) => (
              <span key={line} className="warning-text">
                {' '}
                · {line}
              </span>
            ))}
            {airport.gateway3d && !airport.installedScenery && (
              <span className="muted"> · {t(CommonKey.airportsGateway3d)}</span>
            )}
            {airport.closed && <span className="error"> · {t(CommonKey.airportsClosed)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
