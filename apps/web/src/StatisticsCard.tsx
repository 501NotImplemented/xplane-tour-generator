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
import { Passport } from './Passport';
import { PilotShare } from './share/PilotCardImage';
import { AwardList } from './TourAwards';
import type { DrawnRoute } from './map/route-layers';
import { coverageRoute } from './coverage-view';

/** "BGBW (Narsarsuaq)": the code with the airport's name, when it is known. */
const withName = (ident: string, name: string | undefined): string =>
  name === undefined || name === '' ? ident : `${ident} (${name})`;

/** The names of the airports, looked up one by one; a code not in the database has none. */
function useAirportNames(idents: readonly string[]): (string | undefined)[] {
  const [names, setNames] = useState<Readonly<Record<string, string>>>({});
  const key = idents.join(' ');
  useEffect(() => {
    let live = true;
    for (const ident of key.split(' ').filter((code) => code !== '')) {
      api.airport(ident).then(
        (airport) =>
          live &&
          airport !== undefined &&
          setNames((known) => ({ ...known, [ident]: airport.name })),
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
  }, [key]);
  return idents.map((ident) => names[ident]);
}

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
  const longestNames = useAirportNames(
    statistics?.longest == null ? [] : [statistics.longest.from, statistics.longest.to],
  );

  if (statistics === undefined) {
    return failed ? <p className="error">{t(CommonKey.statisticsFailed)}</p> : null;
  }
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
                from: withName(statistics.longest.from, longestNames[0]),
                to: withName(statistics.longest.to, longestNames[1]),
                distance: `${number(statistics.longest.distanceNm)} NM`,
              })}
            </p>
          )}
          <p className="muted small">{t(CommonKey.statisticsSources, statistics.sources)}</p>
          <PilotShare statistics={statistics} />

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

          <AwardList refresh={lastFlightId} />
          <Passport stamps={statistics.passport} />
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
