/**
 * The M0 shell of the UI: proves the loop server → page → translations →
 * server works end to end. It shows the server status, lets the user switch
 * the language (stored in the server's settings and applied to the tray menu
 * too), reload translation files, and read the translation report. The
 * generator, the tour library and the map follow.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Application,
  CommonKey,
  ServerEvent,
  type HealthResponse,
  type LocalesResponse,
  type RecorderStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { api } from './api-client';
import { noteServerStart, useSessionExpired } from './session';
import { i18next } from './i18n';
import { AirportsCard } from './AirportsCard';
import { FlightsCard } from './FlightsCard';
import { GeneratorCard } from './GeneratorCard';
import { SimulatorCard } from './SimulatorCard';
import { ToursCard } from './ToursCard';
import type { DrawnRoute } from './map/route-layers';

const SecondsPerMinute = 60;
const HealthRefreshMs = 30_000;
const PercentScale = 100;

export function App() {
  const { t, i18n } = useTranslation();
  const [health, setHealth] = useState<HealthResponse>();
  const [locales, setLocales] = useState<LocalesResponse>();
  const [events, setEvents] = useState<EventSource>();
  const sessionExpired = useSessionExpired();
  const [route, setRoute] = useState<DrawnRoute>();
  const [openTour, setOpenTour] = useState<string>();
  const [toursRevision, setToursRevision] = useState(0);
  const [simulatorConnected, setSimulatorConnected] = useState(false);
  const [recorder, setRecorder] = useState<RecorderStatus>();
  const lastFlightId = recorder?.lastFlight?.id;
  const onSimulatorStatus = useCallback(
    (status: XPlaneLinkStatus) => setSimulatorConnected(status.connected),
    [],
  );

  const refresh = useCallback(async () => {
    const [nextHealth, nextLocales] = await Promise.all([api.health(), api.locales()]);
    setHealth(nextHealth);
    setLocales(nextLocales);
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

  const changeLanguage = async (language: string): Promise<void> => {
    await api.setUiLanguage(language);
    await i18n.changeLanguage(language);
  };

  const languageName = (locale: string): string =>
    new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;

  return (
    <main className="shell">
      <header>
        <h1>{Application.displayName}</h1>
        <p className="tagline">{t(CommonKey.appTagline)}</p>
      </header>

      {sessionExpired && (
        <section className="card warning" role="alert">
          {t(CommonKey.appSessionExpired)}
        </section>
      )}

      <section className="card">
        <p>{t(CommonKey.statusServerRunning)}</p>
        {health && (
          <p className="muted">
            {t(CommonKey.statusVersion, { version: health.version })} ·{' '}
            {t(CommonKey.statusUptime, {
              count: Math.floor(health.uptimeSeconds / SecondsPerMinute),
            })}
          </p>
        )}
      </section>

      <SimulatorCard
        events={events}
        onStatus={onSimulatorStatus}
        recorder={recorder}
        onRecorder={setRecorder}
      />

      <GeneratorCard
        selected={route}
        onSelect={setRoute}
        onSaved={(tour) => {
          setToursRevision((revision) => revision + 1);
          setOpenTour(tour.id);
        }}
      />

      <ToursCard
        openId={openTour}
        onOpen={setOpenTour}
        onShow={setRoute}
        revision={toursRevision}
        simulatorConnected={simulatorConnected}
        activeTourId={recorder?.activeTourId ?? null}
        onRecorder={setRecorder}
      />

      <FlightsCard lastFlightId={lastFlightId} />

      <AirportsCard events={events} route={route} />

      <section className="card">
        <label>
          {t(CommonKey.settingsLanguage)}{' '}
          <select
            value={i18n.language}
            onChange={(event) => void changeLanguage(event.target.value)}
          >
            {locales?.locales.map((locale) => (
              <option key={locale.locale} value={locale.locale}>
                {languageName(locale.locale)} ({Math.round(locale.coverage * PercentScale)}%)
              </option>
            ))}
          </select>
        </label>{' '}
        <button type="button" onClick={() => void api.reloadTranslations()}>
          {t(CommonKey.settingsReloadTranslations)}
        </button>
      </section>

      <section className="card">
        <h2>{t(CommonKey.translationReportTitle)}</h2>
        {locales && locales.issues.length === 0 && <p>{t(CommonKey.translationReportClean)}</p>}
        {locales && locales.issues.length > 0 && (
          <>
            <p>{t(CommonKey.translationReportIssues, { count: locales.issues.length })}</p>
            <ul className="issues">
              {locales.issues.map((issue, index) => (
                <li key={index}>
                  <code>
                    {issue.locale}/{issue.namespace} {issue.key}
                  </code>{' '}
                  {issue.kind}: {issue.detail}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
