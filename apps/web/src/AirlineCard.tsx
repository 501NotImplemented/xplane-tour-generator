/**
 * Airlines (plan, section 22.1). A list to browse: each airline's code,
 * name, country, and its base and number of routes once they were
 * downloaded. Opening one shows its routes in a table and on the map, for
 * My aircraft, with "Plan a tour" a click away. Or paste your own list of
 * routes. The data is downloaded only when the pilot asks, and says where
 * it comes from and how old it is.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  CommonKey,
  localCountryName,
  AirlineSort,
  shownAirlineCode,
  ScheduleImportStage,
  ServerEvent,
  type ScheduleImportProgress,
  parseRouteList,
  type Airline,
} from '@xtour/core';
import {
  api,
  type AirlineNetwork,
  type AirlineSearch,
  type AirlineSourceMode,
  type ListedAirline,
  type RouteDeparture,
} from './api-client';
import {
  GapKeys,
  badgeHue,
  drawnNetwork,
  routeKey,
  splitRoutes,
  tickedRoutes,
  countryChoice,
  countryOptions,
  importProgressText,
  boardTitle,
  boardTitles,
} from './airline-view';
import {
  AirlineSearchDelayMs,
  OpenSkyFlightListsUrl,
  OpenSkyTermsUrl,
  ScheduleFileFilter,
} from './airline.constants';
import { AirlineTourPlanner } from './AirlineTourPlanner';
import { BusyLabel } from './BusyLabel';
import { HintTip } from './HintTip';
import { useConfirm } from './ConfirmDialog';
import { MyAircraftPicker } from './MyAircraftPicker';
import { aircraftClassGroups, aircraftClassSummary } from './aircraft-class-view';
import { AircraftClassKeys } from './generator-form';
import { useLengthUnit } from './length-unit';
import { TimetableCard } from './TimetableCard';
import { CountryCombobox } from './CountryCombobox';
import { boardDays } from './TimetableBoard';
import { errorText } from './error-text';
import type { DrawnRoute } from './map/route-layers';

export function AirlineCard({
  onShow,
  onSaved,
  events,
}: {
  onShow: (route: DrawnRoute | undefined) => void;
  /** An airline tour was saved as a grand tour: open it there. */
  onSaved: (grandTourId: string) => void;
  /** The server's events: how far reading the schedules got. */
  events?: EventSource | undefined;
}) {
  const { t, i18n } = useTranslation();
  const { unit } = useLengthUnit();
  const [search, setSearch] = useState<AirlineSearch>();
  const [query, setQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  // What the pilot typed in the country box: it filters once it names a listed country.
  const [countryText, setCountryText] = useState('');
  const [order, setOrder] = useState<{ sort: AirlineSort; descending: boolean }>({
    sort: AirlineSort.none,
    descending: false,
  });
  const confirm = useConfirm();
  // The page of airlines: "Show more" grows it, another search starts it again.
  const [limit, setLimit] = useState(AirlinePage);
  const [baseFilter, setBaseFilter] = useState('');
  // Most airlines of the lists have no routes: those are left out unless asked for.
  const [withRoutes, setWithRoutes] = useState(true);
  const [airline, setAirline] = useState<ListedAirline>();
  const [aircraftClass, setAircraftClass] = useState<AircraftClassId>(AircraftClassId.jet);
  // An opened airline: '' flies each route with the aircraft its fleet would use.
  const [routeClass, setRouteClass] = useState<AircraftClassId | ''>('');
  const [hubsOnly, setHubsOnly] = useState(true);
  const [network, setNetwork] = useState<AirlineNetwork>();
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Which of the schedule buttons is reading: only it shows it is busy.
  const [reading, setReading] = useState<'rfdb' | 'opensky'>();
  const [progress, setProgress] = useState<ScheduleImportProgress>();
  useEffect(() => {
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) => {
      const next = JSON.parse(event.data) as ScheduleImportProgress;
      setProgress(next.stage === ScheduleImportStage.done ? undefined : next);
    };
    events.addEventListener(ServerEvent.scheduleImport, listener);
    return () => events.removeEventListener(ServerEvent.scheduleImport, listener);
  }, [events]);
  const [error, setError] = useState<string>();
  // One list of all sources; this keeps those one source has.
  const [sourceFilter, setSourceFilter] = useState<AirlineSourceMode | ''>('');
  const [with2014, setWith2014] = useState(false);
  // A source downloaded or read: the list is asked for again.
  const [loaded, setLoaded] = useState(0);
  const reloadList = () => setLoaded((now) => now + 1);
  const [ownText, setOwnText] = useState('');
  const planner = useRef<HTMLDivElement>(null);
  // Opening an airline moves the focus to its heading; closing it, back to its row.
  const heading = useRef<HTMLHeadingElement>(null);
  const lastOpened = useRef<string>(undefined);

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
      api
        .airlines(query, 'current', {
          merged: true,
          source: sourceFilter,
          country: countryFilter,
          base: baseFilter,
          withRoutes,
          sort: order.sort,
          descending: order.descending,
          language: i18n.language,
          limit,
        })
        .then(setSearch, (failure: unknown) => setError(errorText(failure, t)));
    }, AirlineSearchDelayMs);
    return () => clearTimeout(timer);
  }, [
    query,
    sourceFilter,
    countryFilter,
    baseFilter,
    withRoutes,
    order,
    limit,
    i18n.language,
    t,
    network,
    loaded,
  ]);

  useEffect(() => {
    setLimit(AirlinePage);
  }, [query, sourceFilter, countryFilter, baseFilter, withRoutes, order]);

  useEffect(() => {
    onShow(network === undefined ? undefined : drawnNetwork(network, unticked));
  }, [network, unticked, onShow]);

  const loadRoutes = (opened: ListedAirline, refresh = false): Promise<void> =>
    run(async () => {
      const next = await api.airlineNetwork({
        code: opened.code,
        ...(routeClass === '' ? {} : { aircraftClass: routeClass }),
        hubsOnly,
        refresh,
        ...(opened.sources === undefined ? {} : { sources: opened.sources }),
        with2014,
      });
      // Ticks stay on the routes still listed: another class or "hubs only" keeps them.
      setNetwork(next);
    });

  // Opening an airline asks for its routes; so does another class or "hubs only".
  useEffect(() => {
    if (airline !== undefined) void loadRoutes(airline);
    // loadRoutes is new on every render.
  }, [airline, routeClass, hubsOnly, with2014]);

  const close = () => {
    setAirline(undefined);
    setNetwork(undefined);
    setUnticked(new Set());
    setRouteClass('');
    setWith2014(false);
  };
  useEffect(() => {
    if (airline !== undefined) heading.current?.focus();
    else if (lastOpened.current !== undefined) {
      document
        .querySelector<HTMLButtonElement>(`[data-airline="${CSS.escape(lastOpened.current)}"]`)
        ?.focus();
    }
  }, [airline]);
  const resetFilters = () => {
    setQuery('');
    setCountryText('');
    setCountryFilter('');
    setBaseFilter('');
    setSourceFilter('');
  };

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
  // Days and times are shown when a schedule or a board gives some.
  const timed = network?.routes.some((route) => (route.departures?.length ?? 0) > 0) === true;
  const ticked = split?.flyable.filter((route) => !unticked.has(routeKey(route))).length ?? 0;
  const routes = useMemo(
    () => (network === undefined ? [] : tickedRoutes(network.routes, unticked)),
    [network, unticked],
  );
  const own = useMemo(() => parseRouteList(ownText), [ownText]);
  const refreshList = (historic: boolean): Promise<void> =>
    run(async () => {
      await api.refreshAirlines(historic);
      reloadList();
    });
  const dates = search?.sourceDates;
  // The first visit: both lists in one go; the schedules need the pilot's files.
  const loadBoth = (): Promise<void> =>
    run(async () => {
      await api.refreshAirlines(false);
      await api.refreshAirlines(true);
      reloadList();
    });
  const sourceDate = (iso: string | null | undefined): string =>
    iso == null ? '—' : new Date(iso).toLocaleDateString(i18n.language, { dateStyle: 'short' });
  const readSchedules = async (
    kind: 'rfdb' | 'opensky',
    work: () => Promise<void>,
  ): Promise<void> => {
    setReading(kind);
    try {
      await run(work);
    } finally {
      setReading(undefined);
      setProgress(undefined);
    }
  };
  // Schedules read before are replaced: asked first, only when there are some.
  const replaceSchedules = async (): Promise<boolean> =>
    dates?.schedules == null ||
    confirm({
      message: t(CommonKey.airlinesSchedulesReplaceConfirm, {
        date: date(dates.schedules),
        source: dates.scheduleKind === 'opensky' ? 'OpenSky Network' : 'Random Flight Database',
      }),
      action: t(CommonKey.airlinesSchedulesReplace),
    });
  // The pilot's own Random Flight Database file, picked in the Windows dialog.
  const importSchedules = (): Promise<void> =>
    readSchedules('rfdb', async () => {
      const { path } = await api.pickPath({
        kind: 'file',
        title: t(CommonKey.airlinesSchedulesPick),
        initial: null,
        filter: ScheduleFileFilter,
      });
      if (path !== null && (await replaceSchedules())) {
        await api.importSchedules(path);
        reloadList();
      }
    });
  // A folder of OpenSky's flight lists the pilot downloaded.
  const importOpenSky = (): Promise<void> =>
    readSchedules('opensky', async () => {
      const { path } = await api.pickPath({
        kind: 'folder',
        title: t(CommonKey.airlinesOpenSkyPick),
        initial: null,
      });
      if (path !== null && (await replaceSchedules())) {
        await api.importSchedules(path);
        reloadList();
      }
    });
  const scheduleButtons = (
    <>
      <button type="button" disabled={busy} onClick={() => void importSchedules()}>
        <BusyLabel busy={reading === 'rfdb'}>{t(CommonKey.airlinesSchedulesImport)}</BusyLabel>
      </button>{' '}
      <button type="button" disabled={busy} onClick={() => void importOpenSky()}>
        <BusyLabel busy={reading === 'opensky'}>{t(CommonKey.airlinesOpenSkyImport)}</BusyLabel>
      </button>
      {reading !== undefined && progress !== undefined && (
        <p className="muted small" role="status">
          {importProgressText(progress, t)}
        </p>
      )}
    </>
  );
  const number = (value: number) => value.toLocaleString(i18n.language);
  const countryName = (name: string) => localCountryName(name, i18n.language);
  // A column's header sorts by it; a second click turns the order round.
  const sortBy = (sort: AirlineSort) =>
    setOrder((now) =>
      now.sort === sort
        ? { sort, descending: !now.descending }
        : { sort, descending: sort === AirlineSort.routes },
    );
  const ariaSort = (sort: AirlineSort): 'ascending' | 'descending' | undefined =>
    order.sort === sort ? (order.descending ? 'descending' : 'ascending') : undefined;
  const sortButton = (sort: AirlineSort, label: string) => (
    <button type="button" className="link sort-header" onClick={() => sortBy(sort)}>
      {label}
      {order.sort === sort && (order.descending ? ' ▼' : ' ▲')}
    </button>
  );
  const countries = useMemo(
    () => countryOptions(search?.countries ?? [], i18n.language),
    [search, i18n.language],
  );

  const aircraft = (
    <MyAircraftPicker onResolved={(resolved) => setAircraftClass(resolved.aircraftClass)} />
  );

  if (airline !== undefined)
    return (
      <section className="card airlines">
        <p>
          <button type="button" className="link" onClick={close}>
            {t(CommonKey.airlinesBack)}
          </button>
        </p>
        <h2 className="airline-heading" ref={heading} tabIndex={-1}>
          <AirlineBadge airline={airline} /> {airline.name}
        </h2>
        {airline.country !== undefined && (
          <p className="muted small">{countryName(airline.country)}</p>
        )}
        <label className="aircraft-field">
          {t(CommonKey.airlinesAircraft)}{' '}
          <select
            value={routeClass}
            onChange={(change) => setRouteClass(change.target.value as AircraftClassId | '')}
          >
            <option value="">{t(CommonKey.airlinesAsFleet)}</option>
            {aircraftClassGroups(t).map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.text}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="field-hint">
            {routeClass !== ''
              ? aircraftClassSummary(routeClass, unit, t)
              : t(
                  network?.parts?.some((part) => part.source === 'historic') === true
                    ? CommonKey.airlinesAsFleetHint
                    : CommonKey.airlinesAsFleetHintCurrent,
                )}
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={hubsOnly}
            onChange={(change) => setHubsOnly(change.target.checked)}
          />{' '}
          {t(CommonKey.airlinesHubsOnly)}
        </label>{' '}
        <HintTip>{t(CommonKey.airlinesHubsOnlyHint)}</HintTip>
        {network?.has2014 === true && (
          <>
            <br />
            <label>
              <input
                type="checkbox"
                checked={with2014}
                onChange={(change) => setWith2014(change.target.checked)}
              />{' '}
              {t(CommonKey.airlinesWith2014)}
            </label>{' '}
            <HintTip>{t(CommonKey.airlinesWith2014Hint)}</HintTip>
          </>
        )}
        {error !== undefined && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        {network === undefined && busy && (
          <p className="muted">
            <BusyLabel busy>{t(CommonKey.airlinesLoading)}</BusyLabel>
          </p>
        )}
        {network !== undefined && split !== undefined && (
          <div className={busy ? 'airline-network reloading' : 'airline-network'} aria-busy={busy}>
            {busy && (
              <p className="muted small" role="status">
                <BusyLabel busy>{t(CommonKey.airlinesReloading)}</BusyLabel>
              </p>
            )}
            <p className="muted small">
              {(
                network.parts ?? [
                  { source: 'current', info: network.source, fetchedAt: network.fetchedAt },
                ]
              ).map((part) => (
                <span key={part.source}>
                  <SourceTag source={part.source} />{' '}
                  {part.source === 'board'
                    ? t(CommonKey.airlinesBoardFrom, {
                        titles: boardTitles(part.boards ?? [], t, i18n.language),
                      })
                    : part.info.schedules === true
                      ? `${t(CommonKey.airlinesSchedulesFrom, { date: date(part.fetchedAt) })} · ${part.info.name}`
                      : t(CommonKey.airlinesDataFrom, {
                          date: date(part.fetchedAt),
                          source: part.info.name,
                          license: part.info.license,
                        })}
                  {part.source === 'current' && (
                    <>
                      {' '}
                      <button
                        type="button"
                        className="link"
                        disabled={busy}
                        onClick={() => void loadRoutes(airline, true)}
                      >
                        {t(CommonKey.airlinesRefreshVrs)}
                      </button>
                    </>
                  )}
                  <br />
                </span>
              ))}
              {network.addedFrom !== undefined && (
                <>
                  <br />
                  {t(CommonKey.airlinesAddedFrom)}{' '}
                  <a href={network.addedFrom.url} target="_blank" rel="noreferrer">
                    {network.addedFrom.title}
                  </a>{' '}
                  ({network.addedFrom.license})
                </>
              )}
            </p>
            <p className="small">
              {network.hubs.length > 0 &&
                `${t(CommonKey.airlinesHubs, { hubs: network.hubs.join(', ') })} · `}
              {t(CommonKey.airlinesCount, {
                shown: network.routes.length,
                all: network.allRoutes,
              })}
            </p>
            <p className="airline-actions">
              <button
                type="button"
                className="primary"
                disabled={routes.length === 0}
                onClick={() =>
                  planner.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              >
                {t(CommonKey.airlinesPlanTour)}
              </button>{' '}
              <span className="muted small">{t(CommonKey.airlinesTicked, { count: ticked })}</span>
            </p>
            <h3>
              {t(CommonKey.airlinesFlyable)} ({split.flyable.length})
            </h3>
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
                <table className="airline-table route-table">
                  <thead>
                    <tr>
                      <th aria-label={t(CommonKey.airlinesTicked, { count: ticked })} />
                      <th>{t(CommonKey.airlinesColFrom)}</th>
                      <th>{t(CommonKey.airlinesColTo)}</th>
                      <th className="figure">NM</th>
                      <th className="figure">{t(CommonKey.airlinesColFlights)}</th>
                      {routeClass === '' && <th>{t(CommonKey.airlinesColAircraft)}</th>}
                      {(network.parts?.length ?? 0) > 1 && (
                        <th>{t(CommonKey.airlinesColSource)}</th>
                      )}
                      {timed && <th>{t(CommonKey.airlinesColTimetable)}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {split.flyable.map((route) => {
                      const key = routeKey(route);
                      return (
                        <tr key={key}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`${route.from} – ${route.to}`}
                              checked={!unticked.has(key)}
                              onChange={() => toggle(key)}
                            />
                          </td>
                          <td>
                            <code>{route.from}</code>
                          </td>
                          <td>
                            <code>{route.to}</code>
                          </td>
                          <td className="figure">
                            {route.distanceNm === null ? '' : Math.round(route.distanceNm)}
                          </td>
                          <td className="figure">{route.flights.length}</td>
                          {routeClass === '' && (
                            <td className="muted">
                              {route.fleetClass === null
                                ? ''
                                : t(AircraftClassKeys[route.fleetClass])}
                            </td>
                          )}
                          {(network.parts?.length ?? 0) > 1 && (
                            <td>
                              {route.sources?.map((source) => (
                                <SourceTag key={source} source={source} />
                              ))}
                            </td>
                          )}
                          {timed && (
                            <td className="small">
                              <Departures flights={route.departures ?? []} />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
            {split.gaps.length > 0 && (
              <details>
                <summary>
                  {t(routeClass === '' ? CommonKey.airlinesGapsFleet : CommonKey.airlinesGaps)} (
                  {split.gaps.length})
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
            <div ref={planner}>
              {routes.length > 0 && (
                <AirlineTourPlanner
                  routes={routes}
                  hubs={network.hubs}
                  code={network.airline.code}
                  mode="current"
                  sources={airline.sources}
                  aircraftClass={routeClass === '' ? undefined : routeClass}
                  onSaved={onSaved}
                />
              )}
            </div>
          </div>
        )}
      </section>
    );

  return (
    <section className="card airlines">
      <h2>{t(CommonKey.airlinesTitle)}</h2>
      <p className="muted small">{t(CommonKey.airlinesIntro)}</p>
      <details className="airline-sources" open={search !== undefined && search.fetchedAt === null}>
        <summary>
          {t(CommonKey.airlinesDataSources)}:{' '}
          <span className="muted small">
            <SourceTag source="current" /> {sourceDate(dates?.current)} ·{' '}
            <SourceTag source="historic" /> {sourceDate(dates?.historic)} ·{' '}
            <SourceTag source="schedules" /> {sourceDate(dates?.schedules)}
          </span>
        </summary>
        <p className="muted small">{t(CommonKey.airlinesDataSourcesIntro)}</p>
        <table className="airline-table small">
          <tbody>
            <tr>
              <td>
                <SourceTag source="current" /> {t(CommonKey.airlinesCurrent)}
              </td>
              <td className="muted">
                {dates?.current == null ? t(CommonKey.airlinesNotYet) : date(dates.current)}
              </td>
              <td>
                <button type="button" disabled={busy} onClick={() => void refreshList(false)}>
                  {t(
                    dates?.current == null ? CommonKey.airlinesDownload : CommonKey.airlinesRefresh,
                  )}
                </button>
              </td>
            </tr>
            <tr>
              <td>
                <SourceTag source="historic" /> {t(CommonKey.airlinesHistoric)}
                <br />
                <span className="muted">{t(CommonKey.airlinesHistoricNote)}</span>
              </td>
              <td className="muted">
                {dates?.historic == null ? t(CommonKey.airlinesNotYet) : date(dates.historic)}
              </td>
              <td>
                <button type="button" disabled={busy} onClick={() => void refreshList(true)}>
                  {t(
                    dates?.historic == null
                      ? CommonKey.airlinesDownloadHistoric
                      : CommonKey.airlinesRefresh,
                  )}
                </button>
              </td>
            </tr>
            <tr>
              <td>
                <SourceTag source="schedules" /> {t(CommonKey.airlinesSchedules)}
                <br />
                <span className="muted">{t(CommonKey.airlinesSchedulesNote)}</span>
              </td>
              <td className="muted">
                {dates?.schedules == null
                  ? t(CommonKey.airlinesNotYet)
                  : `${date(dates.schedules)} · ${dates.scheduleKind === 'opensky' ? `OpenSky Network · ${t(CommonKey.airlinesOpenSkyUtc)}` : 'Random Flight Database'}`}
              </td>
              <td>{scheduleButtons}</td>
            </tr>
            <tr>
              <td>
                <SourceTag source="board" /> {t(CommonKey.airlinesBoard)}
                <br />
                <span className="muted">{t(CommonKey.airlinesBoardNote)}</span>
              </td>
              <td />
              <td />
            </tr>
          </tbody>
        </table>
        <details className="muted small">
          <summary>{t(CommonKey.airlinesOpenSkyHowTitle)}</summary>
          <ol>
            <li>
              {t(CommonKey.airlinesOpenSkyHowDownload)}{' '}
              <a href={OpenSkyFlightListsUrl} target="_blank" rel="noreferrer">
                {OpenSkyFlightListsUrl}
              </a>
            </li>
            <li>
              {t(CommonKey.airlinesOpenSkyHowTerms)}{' '}
              <a href={OpenSkyTermsUrl} target="_blank" rel="noreferrer">
                {OpenSkyTermsUrl}
              </a>
            </li>
            <li>{t(CommonKey.airlinesOpenSkyHowFolder)}</li>
            <li>{t(CommonKey.airlinesOpenSkyHowRead)}</li>
          </ol>
        </details>
      </details>
      {search !== undefined && search.fetchedAt === null && (
        <p className="muted">
          {t(CommonKey.airlinesNothingLoaded)}{' '}
          <button type="button" className="primary" disabled={busy} onClick={() => void loadBoth()}>
            <BusyLabel busy={busy}>{t(CommonKey.airlinesLoadBoth)}</BusyLabel>
          </button>
        </p>
      )}
      {error !== undefined && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
      {search?.fetchedAt != null && (
        <>
          <input
            type="search"
            className="airline-search"
            value={query}
            aria-label={t(CommonKey.airlinesSearch)}
            placeholder={t(CommonKey.airlinesSearchPlaceholder)}
            onChange={(change) => setQuery(change.target.value)}
          />
          <div className="airline-filters">
            <label>
              {t(CommonKey.airlinesFilterCountry)}{' '}
              <CountryCombobox
                options={countries}
                text={countryText}
                label={t(CommonKey.airlinesFilterCountry)}
                placeholder={t(CommonKey.airlinesFilterCountryAny)}
                onText={(text) => {
                  setCountryText(text);
                  if (text.trim() === '') setCountryFilter('');
                  else {
                    const chosen = countryChoice(countries, text);
                    if (chosen !== undefined) setCountryFilter(chosen);
                  }
                }}
                onChoose={(option) => {
                  setCountryText(option.name);
                  setCountryFilter(option.country);
                }}
              />
            </label>
            <label>
              {t(CommonKey.airlinesFilterBase)}{' '}
              <input
                type="search"
                className="airline-base-filter"
                value={baseFilter}
                maxLength={4}
                spellCheck={false}
                placeholder={t(CommonKey.airlinesFilterBasePlaceholder)}
                onChange={(change) => setBaseFilter(change.target.value.trim())}
              />
            </label>
            <label>
              {t(CommonKey.airlinesFilterSource)}{' '}
              <select
                value={sourceFilter}
                onChange={(change) =>
                  setSourceFilter(change.target.value as AirlineSourceMode | '')
                }
              >
                <option value="">{t(CommonKey.airlinesSourceAny)}</option>
                <option value="current">{t(CommonKey.airlinesCurrent)}</option>
                <option value="historic">{t(CommonKey.airlinesHistoric)}</option>
                <option value="schedules">{t(CommonKey.airlinesSchedules)}</option>
                <option value="board">{t(CommonKey.airlinesBoard)}</option>
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                checked={withRoutes}
                onChange={(change) => setWithRoutes(change.target.checked)}
              />
              {t(CommonKey.airlinesWithRoutes)}
            </label>
          </div>
          {search.airlines.length === 0 ? (
            <p className="muted" role="status">
              {t(CommonKey.airlinesNothingFound)}{' '}
              <button type="button" className="link" onClick={resetFilters}>
                {t(CommonKey.airlinesResetFilters)}
              </button>
            </p>
          ) : (
            <table className="airline-table">
              <thead>
                <tr>
                  <th aria-sort={ariaSort(AirlineSort.code)}>
                    {sortButton(AirlineSort.code, t(CommonKey.airlinesColCode))}{' '}
                    <HintTip>{t(CommonKey.airlinesColCodeHint)}</HintTip>
                  </th>
                  <th aria-sort={ariaSort(AirlineSort.name)}>
                    {sortButton(AirlineSort.name, t(CommonKey.airlinesColName))}
                  </th>
                  <th>{t(CommonKey.airlinesColSources)}</th>
                  <th aria-sort={ariaSort(AirlineSort.country)}>
                    {sortButton(AirlineSort.country, t(CommonKey.airlinesColCountry))}{' '}
                    <HintTip>{t(CommonKey.airlinesColCountryHint)}</HintTip>
                  </th>
                  <th aria-sort={ariaSort(AirlineSort.base)}>
                    {sortButton(AirlineSort.base, t(CommonKey.airlinesColBase))}{' '}
                    <HintTip>{t(CommonKey.airlinesColBaseHint)}</HintTip>
                  </th>
                  <th className="figure" aria-sort={ariaSort(AirlineSort.routes)}>
                    {sortButton(AirlineSort.routes, t(CommonKey.airlinesColRoutes))}{' '}
                    <HintTip>{t(CommonKey.airlinesColRoutesHint)}</HintTip>
                  </th>
                </tr>
              </thead>
              <tbody>
                {search.airlines.map((entry) => (
                  <tr key={entry.id ?? entry.code}>
                    <td>
                      <AirlineBadge airline={entry} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        aria-label={t(CommonKey.airlinesOpen, { name: entry.name })}
                        data-airline={entry.id ?? entry.code}
                        onClick={() => {
                          lastOpened.current = entry.id ?? entry.code;
                          setAirline(entry);
                        }}
                      >
                        {entry.name}
                      </button>
                    </td>
                    <td>
                      {(['current', 'historic', 'schedules', 'board'] as const).map(
                        (source) =>
                          entry.sources?.[source] !== undefined && (
                            <SourceTag key={source} source={source} />
                          ),
                      )}
                    </td>
                    <td className="muted">
                      {entry.country === undefined ? '' : countryName(entry.country)}
                    </td>
                    <td
                      className={entry.factsOf2014 === true ? 'facts-old' : undefined}
                      title={
                        entry.factsOf2014 === true ? t(CommonKey.airlinesFactsOf2014) : undefined
                      }
                    >
                      {entry.base === undefined ? (
                        ''
                      ) : (
                        <code title={entry.hubs?.join(', ')}>{entry.base}</code>
                      )}
                      {entry.baseOfWikidata === true && (
                        <sup className="facts-2014" title={t(CommonKey.airlinesBaseOfWikidata)}>
                          WD
                        </sup>
                      )}
                    </td>
                    <td
                      className={entry.factsOf2014 === true ? 'figure facts-old' : 'figure'}
                      title={
                        entry.factsOf2014 === true ? t(CommonKey.airlinesFactsOf2014) : undefined
                      }
                    >
                      {entry.routes === undefined ? '' : number(entry.routes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {search.airlines.some((entry) => entry.factsOf2014 === true) && (
            <p className="muted small">{t(CommonKey.airlinesFactsOf2014)}</p>
          )}
          {search.airlines.some((entry) => entry.baseOfWikidata === true) && (
            <p className="muted small">{t(CommonKey.airlinesBaseOfWikidata)}</p>
          )}
          {search.total > search.airlines.length && (
            <p className="muted small">
              {t(CommonKey.airlinesShownOf, {
                shown: number(search.airlines.length),
                total: number(search.total),
              })}{' '}
              {search.airlines.length < AirlinePageMax && (
                <button
                  type="button"
                  className="link"
                  onClick={() => setLimit((now) => Math.min(now + AirlinePage, AirlinePageMax))}
                >
                  {t(CommonKey.airlinesShowMore, {
                    count: Math.min(AirlinePage, search.total - search.airlines.length),
                  })}
                </button>
              )}
            </p>
          )}
        </>
      )}
      <h3 className="airline-own-section">{t(CommonKey.airlinesOwnSection)}</h3>
      <div className="airline-own-aircraft">
        <p className="small">{t(CommonKey.airlinesOwnAircraft)}</p>
        {aircraft}
      </div>
      <details className="airline-own">
        <summary>{t(CommonKey.airlinesOwnTitle)}</summary>
        <p className="muted small">{t(CommonKey.airlinesOwnIntro)}</p>
        <textarea
          rows={6}
          value={ownText}
          placeholder={'EPWA-EPKK\nEPWA, EPGD\nEPKK - EPGD - EPWR'}
          onChange={(change) => setOwnText(change.target.value)}
        />
        <p className="muted small">
          {t(CommonKey.airlinesOwnRead, { count: own.routes.length })}
          {own.skippedLines.length > 0 &&
            ` ${t(CommonKey.airlinesOwnSkipped, { lines: own.skippedLines.join(', ') })}`}
        </p>
        {own.routes.length > 0 && (
          <AirlineTourPlanner
            routes={own.routes}
            hubs={[]}
            mode="current"
            aircraftClass={aircraftClass}
            onSaved={onSaved}
          />
        )}
      </details>
      <TimetableCard aircraftClass={aircraftClass} onSaved={onSaved} />
    </section>
  );
}

const SourceTagKeys: Readonly<Record<AirlineSourceMode, readonly [CommonKey, CommonKey]>> = {
  current: [CommonKey.airlinesTagCurrent, CommonKey.airlinesCurrent],
  historic: [CommonKey.airlinesTagHistoric, CommonKey.airlinesHistoric],
  schedules: [CommonKey.airlinesTagSchedules, CommonKey.airlinesSchedules],
  board: [CommonKey.airlinesTagBoard, CommonKey.airlinesBoard],
};

/** 1 January of this year was a Monday. */
const MondayYear = 2024;

/** Weekday names, 1 Monday … 7 Sunday, short, in the UI language. */
function weekdayName(day: number, language: string): string {
  return new Date(Date.UTC(MondayYear, 0, day)).toLocaleDateString(language, {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

const DaysPerWeek = 7;

/** Most flights a route's cell lists; the rest are in its tooltip. */
const DeparturesShown = 3;

/** A route's flights as "KBP→LWO Mon Wed 09:00". */
function Departures({ flights }: { readonly flights: readonly RouteDeparture[] }) {
  const { t, i18n } = useTranslation();
  const short = Array.from({ length: DaysPerWeek }, (_, index) =>
    weekdayName(index + 1, i18n.language),
  );
  const lines = flights.map((flight) =>
    [
      `${flight.from}→${flight.to}`,
      boardDays(flight.days, short),
      flight.departs,
      flight.utc === true ? 'UTC' : '',
    ]
      .filter((part) => part !== '')
      .join(' '),
  );
  // The tooltip names the board each flight is on.
  const full = flights.map((flight, index) =>
    flight.board === undefined
      ? (lines[index] ?? '')
      : `${lines[index] ?? ''} — ${boardTitle(flight.board, t, i18n.language)}`,
  );
  return (
    <span title={full.join('\n')}>
      {lines.slice(0, DeparturesShown).map((line) => (
        <span key={line} className="departure">
          {line}
        </span>
      ))}
      {lines.length > DeparturesShown && (
        <span className="muted"> +{lines.length - DeparturesShown}</span>
      )}
    </span>
  );
}

/** Where an airline or a route comes from, as a small mark. */
function SourceTag({ source }: { readonly source: AirlineSourceMode }) {
  const { t } = useTranslation();
  const [label, title] = SourceTagKeys[source];
  return (
    <span className={`source-tag source-${source}`} title={t(title)}>
      {t(label)}
    </span>
  );
}

/** Airlines asked for at a time, and at most ("Show more"). */
const AirlinePage = 30;
const AirlinePageMax = 600;

/** The airline's code on a steady colour: in place of a logo, which the data has not. */
function AirlineBadge({ airline }: { readonly airline: Airline }) {
  const codes = [airline.icao, airline.iata].filter((code) => code !== '');
  return (
    <span
      className="airline-badge"
      style={{ ['--badge-hue' as string]: String(badgeHue(airline.code)) }}
      title={codes.join(' / ')}
    >
      {shownAirlineCode(airline) || '—'}
    </span>
  );
}
