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
  type ReplayPoint,
  type TrackSegment,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { api } from './api-client';
import { noteServerStart, useSessionExpired } from './session';
import { i18next } from './i18n';
import { useAirportDatabase } from './airport-database';
import { NoFilters, toSearchFilters, type FilterState } from './AirportFilters';
import { AirportsCard } from './AirportsCard';
import { FlightsCard } from './FlightsCard';
import { StatisticsCard } from './StatisticsCard';
import { FerrySection } from './FerrySection';
import { FlyingPanel } from './FlyingPanel';
import { GeneratorCard } from './GeneratorCard';
import { GrandTourCard } from './GrandTourCard';
import { SeriesCard } from './SeriesCard';
import { AirlineCard } from './AirlineCard';
import { SettingsPanel } from './SettingsPanel';
import { SimulatorCard } from './SimulatorCard';
import { ToursCard } from './ToursCard';
import { TopBar } from './TopBar';
import type { AircraftPosition } from './map/AirportMap';
import type { DrawnCorner } from './map/draw-layers';
import type { DrawnRoute } from './map/route-layers';
import {
  LogbookView,
  Section,
  SectionLabels,
  loadLogbookView,
  loadSection,
  saveLogbookView,
  saveSection,
} from './shell.constants';
import { LogbookPanelId, LogbookTabs } from './LogbookSection';
import { XPlaneLogbookList } from './XPlaneLogbookList';
import { useTheme } from './theme';
import { PanelResizer, usePanelWidth } from './PanelResizer';

/** MapLibre is most of the UI's size: load the map as its own chunk. */
const AirportMap = lazy(() => import('./map/AirportMap'));

const HealthRefreshMs = 30_000;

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
  // Each section draws its own route; the map shows the one of the section in view.
  const [routes, setRoutes] = useState<Partial<Record<Section, DrawnRoute>>>({});
  // The logbook's page: its flights, or the statistics (which draw a route of their own).
  const [logbookView, setLogbookViewState] = useState<LogbookView>(loadLogbookView);
  const setLogbookView = (next: LogbookView) => {
    setLogbookViewState(next);
    saveLogbookView(next);
  };
  const [statisticsRoute, setStatisticsRoute] = useState<DrawnRoute>();
  const showRoute = useMemo(() => {
    const setter =
      (of: Section) =>
      (next: DrawnRoute | undefined): void =>
        setRoutes((current) => ({ ...current, [of]: next }));
    return {
      plan: setter(Section.plan),
      tours: setter(Section.tours),
      grand: setter(Section.grand),
      series: setter(Section.series),
      airlines: setter(Section.airlines),
      fly: setter(Section.fly),
      ferry: setter(Section.ferry),
    };
  }, []);
  const showingFlights = section === Section.flights && logbookView === LogbookView.flights;
  const route =
    section === Section.flights
      ? logbookView === LogbookView.statistics
        ? statisticsRoute
        : undefined
      : routes[section];
  // The recorded flight opened in Flights, drawn on the map while that section is shown.
  const [openFlight, setOpenFlight] = useState<FlightRecord>();
  const [replayPoint, setReplayPoint] = useState<ReplayPoint>();
  const [offRoute, setOffRoute] = useState<readonly TrackSegment[]>([]);
  const [openTour, setOpenTour] = useState<string>();
  /** A grand tour saved in another section (an airline tour), to open in Grand tours. */
  const [openGrand, setOpenGrand] = useState<string>();
  const [toursRevision, setToursRevision] = useState(0);
  const [xplane, setXPlane] = useState<XPlaneLinkStatus>();
  const [recorder, setRecorder] = useState<RecorderStatus>();
  const lastFlightId = recorder?.lastFlight?.id;
  const airportDatabase = useAirportDatabase(events);
  const [filterState, setFilterState] = useState<FilterState>(NoFilters);
  const filters = useMemo(() => toSearchFilters(filterState), [filterState]);
  const [selectedIdent, setSelectedIdent] = useState<string>();
  // An area drawn on the map for a grand tour.
  const [drawnArea, setDrawnArea] = useState<readonly DrawnCorner[]>([]);
  const [drawingArea, setDrawingArea] = useState(false);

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
    <div className="app">
      <TopBar
        section={section}
        onSection={setSection}
        xplane={xplane}
        recorder={recorder}
        locales={locales}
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
            <GeneratorCard
              onSelect={showRoute.plan}
              onSaved={(tour) => {
                setToursRevision((revision) => revision + 1);
                setOpenTour(tour.id);
                setSection(Section.tours);
              }}
            />,
          )}
          {panel(
            Section.tours,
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
            />,
          )}
          {panel(
            Section.grand,
            <GrandTourCard
              onShow={showRoute.grand}
              onOpenTour={(id) => {
                setToursRevision((revision) => revision + 1);
                setOpenTour(id);
                setSection(Section.tours);
              }}
              onToursChanged={() => {
                // An open tour would redraw the map over the grand tour.
                setOpenTour(undefined);
                setToursRevision((revision) => revision + 1);
              }}
              refreshedAt={airportDatabase?.lastRefresh?.finishedAt}
              area={drawnArea}
              drawing={drawingArea}
              onDrawing={setDrawingArea}
              onArea={setDrawnArea}
              openId={openGrand}
            />,
          )}
          {panel(
            Section.series,
            <SeriesCard
              onShow={showRoute.series}
              onOpenTour={(id) => {
                setToursRevision((revision) => revision + 1);
                setOpenTour(id);
                setSection(Section.tours);
              }}
              onToursChanged={() => {
                // An open tour would redraw the map over the series.
                setOpenTour(undefined);
                setToursRevision((revision) => revision + 1);
              }}
              refreshedAt={airportDatabase?.lastRefresh?.finishedAt}
            />,
          )}
          {panel(
            Section.airlines,
            <AirlineCard
              onShow={showRoute.airlines}
              onSaved={(id) => {
                setOpenTour(undefined);
                setToursRevision((revision) => revision + 1);
                setOpenGrand(id);
                setSection(Section.grand);
              }}
            />,
          )}
          {panel(
            Section.catalog,
            <CatalogCard
              onInstalled={(id) => {
                setToursRevision((revision) => revision + 1);
                setOpenTour(id);
                setSection(Section.tours);
              }}
            />,
          )}
          {panel(
            Section.fly,
            <>
              <FlyingPanel
                recorder={recorder}
                revision={toursRevision}
                visible={section === Section.fly}
                onShow={showRoute.fly}
                onOpenTours={() => setSection(Section.tours)}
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
              <LogbookTabs view={logbookView} onView={setLogbookView} />
              <div id={LogbookPanelId} role="tabpanel">
                {logbookView === LogbookView.flights ? (
                  <>
                    <FlightsCard
                      lastFlightId={lastFlightId}
                      onOpen={setOpenFlight}
                      onReplay={setReplayPoint}
                      onOffRoute={setOffRoute}
                    />
                    <XPlaneLogbookList revision={lastFlightId} />
                  </>
                ) : (
                  <StatisticsCard lastFlightId={lastFlightId} onShow={setStatisticsRoute} />
                )}
              </div>
            </>,
          )}
          {panel(Section.ferry, <FerrySection onShow={showRoute.ferry} />)}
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
            <SettingsPanel health={health} locales={locales} theme={theme} onTheme={setTheme} />,
          )}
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
              refreshedAt={airportDatabase?.lastRefresh?.finishedAt}
              route={route}
              aircraft={aircraft}
              flight={showingFlights ? openFlight : undefined}
              replayPoint={showingFlights ? replayPoint : undefined}
              offRoute={showingFlights ? offRoute : undefined}
              drawing={
                section === Section.grand
                  ? {
                      corners: drawnArea,
                      active: drawingArea,
                      onAdd: (corner) => setDrawnArea((corners) => [...corners, corner]),
                    }
                  : undefined
              }
            />
          </Suspense>
        </section>
      </main>
    </div>
  );
}
