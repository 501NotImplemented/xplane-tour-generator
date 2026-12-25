/**
 * The application window: a bar with the sections and the simulator state,
 * the side panel with the chosen section, and the map, which fills the rest
 * and shows whatever route the panel is working on.
 *
 * Every section stays mounted while hidden, so a half-filled form, an open
 * tour or a search survives a look at another section.
 */
import { CatalogCard } from './CatalogCard';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  InitFlightMinXPlaneVersion,
  ServerEvent,
  type HealthResponse,
  type LocalesResponse,
  type FlightRecord,
  type GeoBox,
  type ReplayPoint,
  type TrackSegment,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { api } from './api-client';
import { noteServerStart, useSessionExpired } from './session';
import { i18next } from './i18n';
import { useAirportDatabase } from './airport-database';
import { SceneryFoldersProvider, useSceneryFoldersStatus } from './scenery-folders';
import { forgetAirportFacts } from './airport-fact';
import { NoFilters, toSearchFilters, type FilterState } from './AirportFilters';
import { AirportsCard } from './AirportsCard';
import { FlightsCard } from './FlightsCard';
import { StatisticsCard } from './StatisticsCard';
import { BadgesCard } from './BadgesCard';
import { BadgeNews } from './BadgeNews';
import { AircraftProfilesCard } from './AircraftProfilesCard';
import { FerryPlannerCard } from './FerryPlannerCard';
import { CyclingRaceCard } from './CyclingRaceCard';
import { FlyingPanel } from './FlyingPanel';
import { GeneratorCard } from './GeneratorCard';
import { GrandTourCard } from './GrandTourCard';
import { AirlineCard } from './AirlineCard';
import { SettingsPanel } from './SettingsPanel';
import { SimulatorCard } from './SimulatorCard';
import { ToursCard } from './ToursCard';
import { WorldToursProgressLine } from './WorldToursProgressLine';
import { TopBar } from './TopBar';
import type { AircraftPosition } from './map/AirportMap';
import type { DrawnCorner } from './map/draw-layers';
import type { DrawnRoute } from './map/route-layers';
import {
  LogbookView,
  LogbookViewLabels,
  PlanMode,
  PlanModeLabels,
  Section,
  SectionLabels,
  SettingsView,
  SettingsViewLabels,
  ToursView,
  ToursViewLabels,
  ViewStorageKey,
  loadSection,
  loadView,
  saveSection,
  saveView,
} from './shell.constants';
import { ViewTabs } from './ViewTabs';
import { ReadinessCard, ReadyPlace } from './ReadinessCard';
import { PlanReadiness } from './PlanReadiness';
import { needsSetup, planBlock } from './readiness-view';
import { GrandPart } from './GrandTourCard';
import { useTheme } from './theme';
import { PanelResizer, usePanelWidth } from './PanelResizer';
import { ToastHost, ToastProvider } from './Toast';

/** MapLibre is most of the UI's size: load the map as its own chunk. */
const AirportMap = lazy(() => import('./map/AirportMap'));

const HealthRefreshMs = 30_000;
const PlanPageId = 'plan-page';
const ToursPageId = 'tours-page';
const LogbookPageId = 'logbook-page';
const SettingsPageId = 'settings-page';

/** The pages that draw a route of their own on the map. */
const RouteSlot = {
  plan: 'plan',
  grandNew: 'grandNew',
  airlines: 'airlines',
  ferry: 'ferry',
  cycling: 'cycling',
  tours: 'tours',
  grand: 'grand',
  fly: 'fly',
} as const;
type RouteSlot = (typeof RouteSlot)[keyof typeof RouteSlot];

/** Whose route the map shows: the page in view. */
function routeSlot(section: Section, plan: PlanMode, tours: ToursView): RouteSlot | undefined {
  if (section === Section.plan)
    return {
      [PlanMode.tour]: RouteSlot.plan,
      [PlanMode.grand]: RouteSlot.grandNew,
      [PlanMode.airline]: RouteSlot.airlines,
      [PlanMode.ferry]: RouteSlot.ferry,
    }[plan];
  if (section === Section.tours)
    return tours === ToursView.tours
      ? RouteSlot.tours
      : tours === ToursView.grand
        ? RouteSlot.grand
        : RouteSlot.cycling;
  return section === Section.fly ? RouteSlot.fly : undefined;
}

export function App() {
  const { t, i18n } = useTranslation();
  const [health, setHealth] = useState<HealthResponse>();
  const [panelWidth, setPanelWidth] = usePanelWidth();
  const [locales, setLocales] = useState<LocalesResponse>();
  // The application's server did not answer the last health check.
  const [serverDown, setServerDown] = useState(false);
  const [events, setEvents] = useState<EventSource>();
  const sessionExpired = useSessionExpired();
  const [theme, setTheme] = useTheme();
  const [section, setSectionState] = useState<Section>(loadSection);
  /** Changes when a profile was saved or removed: the ferry planner reads them again. */
  const [profilesVersion, setProfilesVersion] = useState(0);
  // The page open inside each section, kept between visits.
  const [planMode, setPlanModeState] = useState<PlanMode>(() =>
    loadView(ViewStorageKey.plan, PlanMode),
  );
  const [toursView, setToursViewState] = useState<ToursView>(() =>
    loadView(ViewStorageKey.tours, ToursView),
  );
  const [settingsView, setSettingsViewState] = useState<SettingsView>(() =>
    loadView(ViewStorageKey.settings, SettingsView),
  );
  // The logbook's page: its flights, or the statistics (which draw a route of their own).
  const [logbookView, setLogbookViewState] = useState<LogbookView>(() =>
    loadView(ViewStorageKey.logbook, LogbookView),
  );
  const setPlanMode = (next: PlanMode) => {
    setPlanModeState(next);
    saveView(ViewStorageKey.plan, next);
  };
  const setToursView = (next: ToursView) => {
    setToursViewState(next);
    saveView(ViewStorageKey.tours, next);
  };
  const setSettingsView = (next: SettingsView) => {
    setSettingsViewState(next);
    saveView(ViewStorageKey.settings, next);
  };
  const setLogbookView = (next: LogbookView) => {
    setLogbookViewState(next);
    saveView(ViewStorageKey.logbook, next);
  };
  // Each page draws its own route; the map shows the one of the page in view.
  const [routes, setRoutes] = useState<Partial<Record<RouteSlot, DrawnRoute>>>({});
  const [statisticsRoute, setStatisticsRoute] = useState<DrawnRoute>();
  const showRoute = useMemo(() => {
    const setter =
      (of: RouteSlot) =>
      (next: DrawnRoute | undefined): void =>
        setRoutes((current) => ({ ...current, [of]: next }));
    return Object.fromEntries(
      Object.values(RouteSlot).map((slot) => [slot, setter(slot)]),
    ) as Record<RouteSlot, (next: DrawnRoute | undefined) => void>;
  }, []);
  const showingFlights = section === Section.flights && logbookView === LogbookView.flights;
  const slot = routeSlot(section, planMode, toursView);
  const route =
    section === Section.flights
      ? logbookView === LogbookView.statistics
        ? statisticsRoute
        : undefined
      : slot === undefined
        ? undefined
        : routes[slot];
  // The recorded flight opened in Flights, drawn on the map while that section is shown.
  const [openFlight, setOpenFlight] = useState<FlightRecord>();
  const [replayPoint, setReplayPoint] = useState<ReplayPoint>();
  const [offRoute, setOffRoute] = useState<readonly TrackSegment[]>([]);
  const [openTour, setOpenTour] = useState<string>();
  /** A grand tour made in Planning (or an airline tour), to open in Tours → Grand tours. */
  const [openGrand, setOpenGrand] = useState<{ readonly id: string }>();
  const showGrand = (id: string) => {
    setOpenTour(undefined);
    setToursRevision((revision) => revision + 1);
    setOpenGrand({ id });
    setToursView(ToursView.grand);
    setSection(Section.tours);
  };
  const showTour = (id: string) => {
    setToursRevision((revision) => revision + 1);
    setOpenTour(id);
    setToursView(ToursView.tours);
    setSection(Section.tours);
  };
  const [toursRevision, setToursRevision] = useState(0);
  /** An airport picked on the map to plan a tour from. */
  const [departFrom, setDepartFrom] = useState<{
    readonly ident: string;
    readonly hamburger?: boolean;
  }>();
  // What the map shows: the tour list can keep the tours in view.
  const [mapView, setMapView] = useState<GeoBox>();
  const [xplane, setXPlane] = useState<XPlaneLinkStatus>();
  const [recorder, setRecorder] = useState<RecorderStatus>();
  const lastFlightId = recorder?.lastFlight?.id;
  const airportDatabase = useAirportDatabase(events);
  const sceneryFolders = useSceneryFoldersStatus(events);
  /** Changes with the airport data: X-Plane's files read again, or a scenery folder. */
  const airportsVersion = `${airportDatabase?.lastRefresh?.finishedAt ?? ''}|${sceneryFolders.version}`;
  // Before the pages below ask again.
  useMemo(forgetAirportFacts, [airportsVersion]);
  const [filterState, setFilterState] = useState<FilterState>(NoFilters);
  const filters = useMemo(() => toSearchFilters(filterState), [filterState]);
  const [selectedIdent, setSelectedIdent] = useState<string>();
  // An area drawn on the map for a grand tour.
  const [drawnArea, setDrawnArea] = useState<readonly DrawnCorner[]>([]);
  const [drawingArea, setDrawingArea] = useState(false);
  // Places to fly over picked on the map for the generator.
  const [pickingPlace, setPickingPlace] = useState(false);
  const [pickedPlace, setPickedPlace] = useState<{ latitude: number; longitude: number }>();

  const setSection = useCallback((next: Section) => {
    setSectionState(next);
    saveSection(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [nextHealth, nextLocales] = await Promise.all([api.health(), api.locales()]);
      setHealth(nextHealth);
      setLocales(nextLocales);
      setServerDown(false);
    } catch {
      // The application was closed or is restarting: say so instead of failing quietly.
      setHealth(undefined);
      setServerDown(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), HealthRefreshMs);
    const events = api.events();
    setEvents(events);
    events.addEventListener(ServerEvent.hello, (event) => {
      const { startedAt } = JSON.parse(event.data) as { startedAt?: number };
      if (typeof startedAt === 'number') noteServerStart(startedAt);
    });
    events.addEventListener(ServerEvent.uiLanguageChanged, (event) => {
      const { uiLanguage } = JSON.parse(event.data) as { uiLanguage: string };
      void i18next.changeLanguage(uiLanguage);
    });
    void api.recorder().then(setRecorder);
    events.addEventListener(ServerEvent.recorder, (event) => {
      setRecorder(JSON.parse(event.data) as RecorderStatus);
    });
    events.addEventListener(ServerEvent.toursChanged, () => {
      setToursRevision((revision) => revision + 1);
    });
    events.addEventListener(ServerEvent.localesReloaded, () => {
      void i18next.reloadResources().then(() => i18next.changeLanguage(i18next.language));
      void refresh();
    });
    return () => {
      clearInterval(timer);
      events.close();
    };
  }, [refresh]);

  // A finished flight may have changed a tour's progress: read the tours again.
  useEffect(() => {
    if (lastFlightId !== undefined) setToursRevision((revision) => revision + 1);
  }, [lastFlightId]);

  const telemetry = xplane?.connected === true ? xplane.lastTelemetry : null;
  const canStartFlights =
    xplane?.connected === true && (xplane.xplaneVersion ?? 0) >= InitFlightMinXPlaneVersion;
  const aircraft = useMemo<AircraftPosition | undefined>(() => {
    const latitude = telemetry?.['latitude'];
    const longitude = telemetry?.['longitude'];
    if (latitude === undefined || longitude === undefined) return undefined;
    return { latitude, longitude, headingDegrees: telemetry?.['trueHeadingDegrees'] ?? 0 };
  }, [telemetry]);

  const panel = (id: Section, content: ReactNode) => (
    <div
      key={id}
      id={`panel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      aria-label={t(SectionLabels[id])}
      hidden={section !== id}
      className="panel-section"
    >
      {content}
    </div>
  );

  return (
    <SceneryFoldersProvider value={sceneryFolders}>
      <ToastProvider>
        <div className="app">
          <TopBar
            section={section}
            onSection={setSection}
            xplane={xplane}
            recorder={recorder}
            locales={locales}
            attention={needsSetup(xplane, airportDatabase) ? [Section.settings] : []}
            onLanguage={(language) => {
              // Stored in the server's settings, so the tray menu follows.
              void api.setUiLanguage(language).then(() => i18n.changeLanguage(language));
            }}
          />
          {serverDown && !sessionExpired && (
            <p className="banner" role="alert">
              {t(CommonKey.appServerDown)}
            </p>
          )}
          {sessionExpired && (
            <p className="banner" role="alert">
              {t(CommonKey.appSessionExpired)}
            </p>
          )}
          <main className="workspace" style={{ ['--panel-width' as string]: `${panelWidth}px` }}>
            <aside className="panel">
              {panel(
                Section.plan,
                <>
                  <PlanReadiness
                    xplane={xplane}
                    airports={airportDatabase}
                    onOpenAirports={() => setSection(Section.airports)}
                  />
                  <ViewTabs
                    views={Object.values(PlanMode)}
                    labels={PlanModeLabels}
                    view={planMode}
                    onView={setPlanMode}
                    label={t(CommonKey.shellPlanModes)}
                    panelId={PlanPageId}
                  />
                  <div id={PlanPageId} role="tabpanel">
                    {planMode === PlanMode.tour && (
                      <GeneratorCard
                        onSelect={showRoute.plan}
                        onSaved={(tour) => showTour(tour.id)}
                        departure={departFrom}
                        picking={pickingPlace}
                        onPicking={setPickingPlace}
                        picked={pickedPlace}
                        blocked={planBlock(xplane, airportDatabase) !== undefined}
                      />
                    )}
                    {planMode === PlanMode.grand && (
                      <GrandTourCard
                        part={GrandPart.create}
                        onCreated={showGrand}
                        onShow={showRoute.grandNew}
                        onOpenTour={showTour}
                        onToursChanged={() => setToursRevision((revision) => revision + 1)}
                        refreshedAt={airportsVersion}
                        area={drawnArea}
                        drawing={drawingArea}
                        onDrawing={setDrawingArea}
                        onArea={setDrawnArea}
                      />
                    )}
                    {planMode === PlanMode.airline && (
                      <AirlineCard
                        onShow={showRoute.airlines}
                        onSaved={showGrand}
                        events={events}
                      />
                    )}
                    {planMode === PlanMode.ferry && (
                      <FerryPlannerCard
                        onShow={showRoute.ferry}
                        profilesVersion={profilesVersion}
                        onOpenProfiles={() => {
                          setSettingsView(SettingsView.aircraft);
                          setSection(Section.settings);
                        }}
                      />
                    )}
                  </div>
                </>,
              )}
              {panel(
                Section.tours,
                <>
                  <ViewTabs
                    views={Object.values(ToursView)}
                    labels={ToursViewLabels}
                    view={toursView}
                    onView={setToursView}
                    label={t(CommonKey.shellToursViews)}
                    panelId={ToursPageId}
                  />
                  <div id={ToursPageId} role="tabpanel">
                    <div hidden={toursView !== ToursView.tours}>
                      <WorldToursProgressLine events={events} />
                      <ToursCard
                        openId={openTour}
                        onOpen={setOpenTour}
                        onShow={showRoute.tours}
                        revision={toursRevision}
                        simulatorConnected={xplane?.connected === true}
                        canStartFlights={canStartFlights}
                        activeTourId={recorder?.activeTourId ?? null}
                        activeTestFly={recorder?.testFly ?? false}
                        onRecorder={setRecorder}
                        locales={locales?.locales.map((entry) => entry.locale) ?? []}
                        onGrandImported={showGrand}
                        mapView={mapView}
                      />
                    </div>
                    <div hidden={toursView !== ToursView.grand}>
                      <GrandTourCard
                        part={GrandPart.library}
                        onNew={() => {
                          setPlanMode(PlanMode.grand);
                          setSection(Section.plan);
                        }}
                        onShow={showRoute.grand}
                        onOpenTour={showTour}
                        onToursChanged={() => {
                          // An open tour would redraw the map over the grand tour.
                          setOpenTour(undefined);
                          setToursRevision((revision) => revision + 1);
                        }}
                        refreshedAt={airportsVersion}
                        area={drawnArea}
                        drawing={drawingArea}
                        onDrawing={setDrawingArea}
                        onArea={setDrawnArea}
                        openRequest={openGrand}
                        revision={toursRevision}
                      />
                    </div>
                    {toursView === ToursView.catalog && (
                      <>
                        <CyclingRaceCard
                          onShow={showRoute.cycling}
                          onSaved={(id) => showTour(id)}
                          onSavedWeeks={showGrand}
                        />
                        <CatalogCard onInstalled={showTour} />
                      </>
                    )}
                  </div>
                </>,
              )}
              {panel(
                Section.fly,
                <>
                  <FlyingPanel
                    recorder={recorder}
                    revision={toursRevision}
                    visible={section === Section.fly}
                    onShow={showRoute.fly}
                    onOpenTours={() => {
                      setToursView(ToursView.tours);
                      setSection(Section.tours);
                    }}
                    canStartFlights={canStartFlights}
                  />
                  <SimulatorCard
                    events={events}
                    onStatus={setXPlane}
                    recorder={recorder}
                    onRecorder={setRecorder}
                  />
                </>,
              )}
              {panel(
                Section.flights,
                <>
                  <ViewTabs
                    views={Object.values(LogbookView)}
                    labels={LogbookViewLabels}
                    view={logbookView}
                    onView={setLogbookView}
                    label={t(CommonKey.logbookViews)}
                    panelId={LogbookPageId}
                  />
                  <div id={LogbookPageId} role="tabpanel">
                    {logbookView === LogbookView.flights ? (
                      <>
                        <FlightsCard
                          lastFlightId={lastFlightId}
                          onOpen={setOpenFlight}
                          onReplay={setReplayPoint}
                          onOffRoute={setOffRoute}
                        />
                      </>
                    ) : logbookView === LogbookView.statistics ? (
                      <StatisticsCard lastFlightId={lastFlightId} onShow={setStatisticsRoute} />
                    ) : (
                      <BadgesCard lastFlightId={lastFlightId} />
                    )}
                  </div>
                </>,
              )}
              {panel(
                Section.airports,
                <AirportsCard
                  status={airportDatabase}
                  filterState={filterState}
                  filters={filters}
                  onFilterState={setFilterState}
                  selectedIdent={selectedIdent}
                  onSelect={setSelectedIdent}
                />,
              )}
              {panel(
                Section.settings,
                <>
                  <ReadinessCard
                    xplane={xplane}
                    airports={airportDatabase}
                    onXPlane={setXPlane}
                    revision={section}
                    settingsBackup={health?.settingsBackup ?? null}
                    onGo={(place) => {
                      if (place === ReadyPlace.catalog) {
                        setToursView(ToursView.catalog);
                        setSection(Section.tours);
                      } else if (place === ReadyPlace.airports) setSection(Section.airports);
                      else {
                        setSettingsView(SettingsView.general);
                        setSection(Section.settings);
                      }
                    }}
                  />
                  <ViewTabs
                    views={Object.values(SettingsView)}
                    labels={SettingsViewLabels}
                    view={settingsView}
                    onView={setSettingsView}
                    label={t(CommonKey.shellSettingsViews)}
                    panelId={SettingsPageId}
                  />
                  <div id={SettingsPageId} role="tabpanel">
                    {settingsView === SettingsView.aircraft ? (
                      <AircraftProfilesCard
                        onChanged={() => setProfilesVersion((version) => version + 1)}
                      />
                    ) : (
                      <SettingsPanel
                        view={settingsView}
                        health={health}
                        locales={locales}
                        theme={theme}
                        onTheme={setTheme}
                        xplaneFolder={xplane?.installationPath}
                      />
                    )}
                  </div>
                </>,
              )}
              <BadgeNews lastFlightId={lastFlightId} />
              <ToastHost />
            </aside>
            <PanelResizer width={panelWidth} onWidth={setPanelWidth} />
            <section className="map-pane" aria-label={t(CommonKey.mapTitle)}>
              <Suspense fallback={<div className="map map-loading" />}>
                <AirportMap
                  filters={filters}
                  selectedIdent={selectedIdent}
                  onSelect={(ident) => {
                    setSelectedIdent(ident);
                  }}
                  onDeselect={() => setSelectedIdent(undefined)}
                  onDepart={(ident, hamburger) => {
                    setSelectedIdent(undefined);
                    setDepartFrom(hamburger === true ? { ident, hamburger } : { ident });
                    setPlanMode(PlanMode.tour);
                    setSection(Section.plan);
                  }}
                  refreshedAt={airportsVersion}
                  onView={setMapView}
                  route={route}
                  aircraft={aircraft}
                  flight={showingFlights ? openFlight : undefined}
                  replayPoint={showingFlights ? replayPoint : undefined}
                  offRoute={showingFlights ? offRoute : undefined}
                  drawing={
                    section === Section.plan && planMode === PlanMode.grand
                      ? {
                          corners: drawnArea,
                          active: drawingArea,
                          onAdd: (corner) => setDrawnArea((corners) => [...corners, corner]),
                        }
                      : section === Section.plan && planMode === PlanMode.tour && pickingPlace
                        ? {
                            corners: [],
                            active: true,
                            onAdd: ([longitude, latitude]) =>
                              setPickedPlace({ latitude, longitude }),
                          }
                        : undefined
                  }
                />
              </Suspense>
            </section>
          </main>
        </div>
      </ToastProvider>
    </SceneryFoldersProvider>
  );
}
