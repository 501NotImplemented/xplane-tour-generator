/**
 * Airlines (plan, section 22.1, slice 1): find an airline, see its routes
 * for an aircraft class, through its hubs or all, untick the ones not
 * wanted, and the network on the map. The data is downloaded only when
 * the pilot asks, and says where it comes from and how old it is.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  AirlineTourDefaultPartLegs,
  CommonKey,
  GrandTourLimit,
  type Airline,
} from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import {
  api,
  type AirlineNetwork,
  type AirlineSearch,
  type AirlineTourBody,
  type AirlineTourPreview,
} from './api-client';
import {
  GapKeys,
  drawnNetwork,
  routeKey,
  splitRoutes,
  startAirports,
  tickedRoutes,
} from './airline-view';
import { errorText } from './error-text';
import type { DrawnRoute } from './map/route-layers';

/** Typing pauses this long before the search runs. */
const SearchDelayMs = 200;
const MinutesPerHour = 60;

export function AirlineCard({
  onShow,
  onSaved,
}: {
  onShow: (route: DrawnRoute | undefined) => void;
  /** An airline tour was saved as a grand tour: open it there. */
  onSaved: (grandTourId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState<AirlineSearch>();
  const [query, setQuery] = useState('');
  const [airline, setAirline] = useState<Airline>();
  const [aircraftClass, setAircraftClass] = useState<AircraftClassId>(AircraftClassId.jet);
  const [hubsOnly, setHubsOnly] = useState(true);
  const [network, setNetwork] = useState<AirlineNetwork>();
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [start, setStart] = useState('');
  const [partLegs, setPartLegs] = useState<number>(AirlineTourDefaultPartLegs);
  const [preview, setPreview] = useState<AirlineTourPreview>();
  const [saved, setSaved] = useState<{ id: string; parts: number }>();

  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      api.airlines(query).then(setSearch, (failure: unknown) => setError(errorText(failure, t)));
    }, SearchDelayMs);
    return () => clearTimeout(timer);
  }, [query, t]);

  useEffect(() => {
    onShow(network === undefined ? undefined : drawnNetwork(network, unticked));
    setPreview(undefined);
    setSaved(undefined);
  }, [network, unticked, onShow]);

  const showRoutes = (refresh = false): Promise<void> =>
    run(async () => {
      if (airline === undefined) return;
      const next = await api.airlineNetwork({
        code: airline.code,
        aircraftClass,
        hubsOnly,
        refresh,
      });
      setNetwork(next);
      setUnticked(new Set());
      setStart(next.hubs[0] ?? '');
    });

  const toggle = (key: string): void =>
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const date = (iso: string): string =>
    new Date(iso).toLocaleDateString(i18n.language, { dateStyle: 'medium' });
  const split = network === undefined ? undefined : splitRoutes(network.routes);
  const ticked = split?.flyable.filter((route) => !unticked.has(routeKey(route))).length ?? 0;
  const routes = network === undefined ? [] : tickedRoutes(network.routes, unticked);
  const starts = network === undefined ? [] : startAirports(routes, network.hubs);
  const body = (): AirlineTourBody => ({
    code: network?.airline.code ?? '',
    aircraftClass,
    routes,
    partLegs,
    ...(start !== '' && starts.includes(start) ? { start } : {}),
  });

  return (
    <section className="card airlines">
      <h2>{t(CommonKey.airlinesTitle)}</h2>
      <p className="muted small">{t(CommonKey.airlinesIntro)}</p>
      {search !== undefined && search.fetchedAt === null ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(async () => setSearch(await api.refreshAirlines()))}
        >
          {t(CommonKey.airlinesDownload)}
        </button>
      ) : (
        search !== undefined && (
          <p className="muted small">
            {t(CommonKey.airlinesDataFrom, {
              date: date(search.fetchedAt ?? ''),
              source: search.source.name,
              license: search.source.license,
            })}{' '}
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => void run(async () => setSearch(await api.refreshAirlines()))}
            >
              {t(CommonKey.airlinesRefresh)}
            </button>
          </p>
        )
      )}
      {search?.fetchedAt != null && (
        <>
          <label>
            {t(CommonKey.airlinesSearch)}{' '}
            <input
              value={query}
              placeholder={t(CommonKey.airlinesSearchPlaceholder)}
              onChange={(change) => setQuery(change.target.value)}
            />
          </label>
          <ul className="airline-results">
            {search.airlines.map((entry) => (
              <li key={entry.code}>
                <label>
                  <input
                    type="radio"
                    name="airline"
                    checked={airline?.code === entry.code}
                    onChange={() => setAirline(entry)}
                  />{' '}
                  {entry.name} ({[entry.icao, entry.iata].filter((code) => code !== '').join(' / ')}
                  )
                </label>
              </li>
            ))}
          </ul>
          <AircraftClassSelect value={aircraftClass} onChange={setAircraftClass} />
          <label>
            <input
              type="checkbox"
              checked={hubsOnly}
              onChange={(change) => setHubsOnly(change.target.checked)}
            />{' '}
            {t(CommonKey.airlinesHubsOnly)}
          </label>{' '}
          <button
            type="button"
            disabled={busy || airline === undefined}
            onClick={() => void showRoutes()}
          >
            {t(CommonKey.airlinesShow)}
          </button>
        </>
      )}
      {error !== undefined && <p className="error small">{error}</p>}
      {network !== undefined && split !== undefined && (
        <div className="airline-network">
          <h3>{network.airline.name}</h3>
          <p className="muted small">
            {t(CommonKey.airlinesDataFrom, {
              date: date(network.fetchedAt),
              source: network.source.name,
              license: network.source.license,
            })}{' '}
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => void showRoutes(true)}
            >
              {t(CommonKey.airlinesRefresh)}
            </button>
          </p>
          <p className="small">
            {t(CommonKey.airlinesHubs, { hubs: network.hubs.join(', ') })} ·{' '}
            {t(CommonKey.airlinesCount, { shown: network.routes.length, all: network.allRoutes })}
          </p>
          <h4>
            {t(CommonKey.airlinesFlyable)} ({split.flyable.length}) ·{' '}
            {t(CommonKey.airlinesTicked, { count: ticked })}
          </h4>
          {split.flyable.length === 0 ? (
            <p className="muted small">{t(CommonKey.airlinesNone)}</p>
          ) : (
            <>
              <button type="button" className="link" onClick={() => setUnticked(new Set())}>
                {t(CommonKey.airlinesTickAll)}
              </button>{' '}
              <button
                type="button"
                className="link"
                onClick={() => setUnticked(new Set(split.flyable.map(routeKey)))}
              >
                {t(CommonKey.airlinesUntickAll)}
              </button>
              <ul className="airline-routes">
                {split.flyable.map((route) => (
                  <li key={routeKey(route)}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!unticked.has(routeKey(route))}
                        onChange={() => toggle(routeKey(route))}
                      />{' '}
                      {route.from} – {route.to}
                      {route.distanceNm === null ? '' : ` · ${Math.round(route.distanceNm)} NM`}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          {routes.length > 0 && (
            <div className="airline-tour">
              <h4>{t(CommonKey.airlinesTourTitle)}</h4>
              <p className="muted small">{t(CommonKey.airlinesTourIntro)}</p>
              <label>
                {t(CommonKey.airlinesTourStart)}{' '}
                <select
                  value={starts.includes(start) ? start : ''}
                  onChange={(change) => {
                    setStart(change.target.value);
                    setPreview(undefined);
                  }}
                >
                  <option value="">{t(CommonKey.airlinesTourStartAny)}</option>
                  {starts.map((ident) => (
                    <option key={ident} value={ident}>
                      {ident}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <label>
                {t(CommonKey.airlinesTourPartLegs)}{' '}
                <input
                  type="number"
                  min={GrandTourLimit.minStageLegs}
                  max={GrandTourLimit.maxStageLegs}
                  value={partLegs}
                  onChange={(change) => {
                    setPartLegs(Number(change.target.value));
                    setPreview(undefined);
                  }}
                />
              </label>{' '}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => setPreview(await api.airlineTourPreview(body())))
                }
              >
                {t(CommonKey.airlinesTourPreview)}
              </button>{' '}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const view = await api.createAirlineTour(body());
                    setSaved({ id: view.grandTour.id, parts: view.grandTour.stages.length });
                  })
                }
              >
                {t(CommonKey.airlinesTourSave)}
              </button>
              {preview !== undefined && (
                <div className="small">
                  <p>
                    {t(CommonKey.airlinesTourSummary, {
                      routes: preview.routes,
                      positioning: preview.positioning,
                      parts: preview.stages.length,
                      distance: Math.round(preview.distanceNm).toLocaleString(i18n.language),
                      hours: Math.round(preview.flightMinutes / MinutesPerHour),
                    })}{' '}
                    {t(CommonKey.airlinesTourStarts, { ident: preview.stops[0]?.ident ?? '' })}
                  </p>
                  {preview.jumps > 0 && (
                    <p className="error">
                      {t(CommonKey.airlinesTourJumps, { count: preview.jumps })}
                    </p>
                  )}
                  {preview.unknown.length > 0 && (
                    <p className="muted">
                      {t(CommonKey.airlinesTourUnknown, {
                        routes: preview.unknown.map(([a, b]) => `${a}–${b}`).join(', '),
                      })}
                    </p>
                  )}
                </div>
              )}
              {saved !== undefined && (
                <p className="small">
                  {t(CommonKey.airlinesTourSaved, { count: saved.parts })}{' '}
                  <button type="button" className="link" onClick={() => onSaved(saved.id)}>
                    {t(CommonKey.airlinesTourOpen)}
                  </button>
                </p>
              )}
            </div>
          )}
          {split.gaps.length > 0 && (
            <details>
              <summary>
                {t(CommonKey.airlinesGaps)} ({split.gaps.length})
              </summary>
              <ul className="airline-routes small">
                {split.gaps.map((route) => (
                  <li key={routeKey(route)}>
                    {route.from} – {route.to}: {route.gap === null ? '' : t(GapKeys[route.gap])}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
