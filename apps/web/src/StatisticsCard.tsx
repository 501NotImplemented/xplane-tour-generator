/**
 * The pilot's statistics (plan, section 22.1, item 3, slice 2): totals,
 * airports, countries and regions, by aircraft and by year, and the
 * airline networks' progress. From X-Plane's logbook and the recorder;
 * local, no comparison with other pilots.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type PilotStatisticsResponse, type StatisticsGroup } from '@xtour/core';
import { api } from './api-client';
import { countryNamer } from './tour-list-view';
import type { DrawnRoute } from './map/route-layers';
import { coverageRoute } from './coverage-view';

export function StatisticsCard({
  lastFlightId,
  onShow,
}: {
  lastFlightId: string | undefined;
  /** The coverage map: where the pilot has been, drawn while the section is shown. */
  onShow: (route: DrawnRoute | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const [statistics, setStatistics] = useState<PilotStatisticsResponse>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.pilotStatistics().then(
      (next) => {
        setStatistics(next);
        onShow(coverageRoute(next));
      },
      () => setFailed(true),
    );
  }, [lastFlightId, onShow]);

  if (statistics === undefined) {
    return failed ? <p className="error">{t(CommonKey.statisticsFailed)}</p> : null;
  }
  const country = countryNamer(i18n.language);
  const number = (value: number) => value.toLocaleString(i18n.language);
  return (
    <section className="card statistics">
      <h2>{t(CommonKey.statisticsTitle)}</h2>
      <p className="muted small">{t(CommonKey.statisticsIntro)}</p>
      {statistics.flights === 0 ? (
        <p className="muted">{t(CommonKey.statisticsNone)}</p>
      ) : (
        <>
          <dl className="statistics-totals">
            <Total label={t(CommonKey.statisticsFlights)} value={number(statistics.flights)} />
            <Total label={t(CommonKey.statisticsHours)} value={number(statistics.hours)} />
            <Total label={t(CommonKey.statisticsLandings)} value={number(statistics.landings)} />
            <Total
              label={t(CommonKey.statisticsDistance)}
              value={`${number(statistics.distanceNm)} NM`}
            />
            <Total label={t(CommonKey.statisticsAirports)} value={number(statistics.airports)} />
            <Total
              label={t(CommonKey.statisticsCountries)}
              value={number(statistics.countries.length)}
            />
            <Total label={t(CommonKey.statisticsRegions)} value={number(statistics.regions)} />
          </dl>
          {statistics.since !== null && (
            <p>{t(CommonKey.statisticsSince, { date: statistics.since })}</p>
          )}
          {statistics.longest !== null && (
            <p>
              {t(CommonKey.statisticsLongest, {
                from: statistics.longest.from,
                to: statistics.longest.to,
                distance: `${number(statistics.longest.distanceNm)} NM`,
              })}
            </p>
          )}
          <p className="muted small">{t(CommonKey.statisticsSources, statistics.sources)}</p>

          {statistics.airlines.length > 0 && (
            <>
              <h3>{t(CommonKey.statisticsAirlines)}</h3>
              <ul>
                {statistics.airlines.map((entry) => (
                  <li key={entry.id}>
                    {t(CommonKey.statisticsAirlineProgress, { ...entry })}
                    <progress max={entry.total} value={entry.flown} />
                  </li>
                ))}
              </ul>
            </>
          )}

          {statistics.countries.length > 0 && (
            <>
              <h3>{t(CommonKey.statisticsByCountry)}</h3>
              <ul className="statistics-list">
                {statistics.countries.map((entry) => (
                  <li key={entry.code}>
                    {country(entry.code)} <span className="muted">{entry.airports}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Groups title={t(CommonKey.statisticsByAircraft)} groups={statistics.byAircraft} />
          <Groups title={t(CommonKey.statisticsByYear)} groups={statistics.byYear} />
        </>
      )}
    </section>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="muted">{label}</dt>
      <dd className="figure">{value}</dd>
    </div>
  );
}

function Groups({ title, groups }: { title: string; groups: readonly StatisticsGroup[] }) {
  const { t } = useTranslation();
  if (groups.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul className="statistics-list">
        {groups.map((group) => (
          <li key={group.name}>
            {group.name}{' '}
            <span className="muted">
              {t(CommonKey.statisticsGroup, { flights: group.flights, hours: group.hours })}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
