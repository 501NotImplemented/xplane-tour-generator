/**
 * What a leg's details tell about its airports (as IVAO tour pages do for
 * each leg): the destination's elevation, runways and frequencies from the
 * airport database, the opening of its Wikipedia article and of the place it
 * serves, and on request the real-world METARs of both ends. Nothing here is
 * made up: what no source has is left out.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { chartLinks } from '@xtour/core';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  type AirportAbout,
  type AirportDetail,
  type MetarReport,
  type MetarReports,
  type WikipediaExtract,
} from '@xtour/core';
import { api } from './api-client';
import { ChartLinks } from './ChartLinks';
import { frequencyLabel, runwaySurfaceKey } from './leg-view';

const MetarRadiusNm = 50;
/** Radio frequencies are read to kilohertz: 118.105. */
const FrequencyDecimals = 3;

/**
 * The leg's details in the order of the flight, each part under its own
 * heading: the departure airport (first leg only), what is on the way, the
 * destination and the weather at both ends.
 */
export function LegBriefing({
  from,
  to,
  departureToo,
  children,
}: {
  from: string;
  to: string;
  departureToo: boolean;
  /** What lies on the way: terrain, sights, reporting points, airspaces. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [metars, setMetars] = useState<MetarReports | 'loading' | 'failed'>();

  const askMetars = () => {
    setMetars('loading');
    api.metars([from, to]).then(setMetars, () => setMetars('failed'));
  };

  return (
    <div className="leg-briefing">
      {departureToo && <AirportFacts ident={from} title={t(CommonKey.legsDepartureAirport)} />}
      {children !== undefined && (
        <section className="leg-section">
          <h3 className="leg-section-title">{t(CommonKey.legsOnTheWay)}</h3>
          {children}
        </section>
      )}
      <AirportFacts ident={to} title={t(CommonKey.legsDestinationAirport)} />
      <section className="leg-section leg-metar">
        <h3 className="leg-section-title">{t(CommonKey.legsWeather)}</h3>
        <p>
          <button type="button" disabled={metars === 'loading'} onClick={askMetars}>
            {t(metars === undefined ? CommonKey.legsMetar : CommonKey.legsMetarAgain)}
          </button>{' '}
          <span className="muted">{t(CommonKey.legsMetarHint)}</span>
        </p>
        {metars === 'loading' && <p className="muted">{t(CommonKey.legsLookingUp)}</p>}
        {metars === 'failed' && <p className="error">{t(CommonKey.legsMetarFailed)}</p>}
        {typeof metars === 'object' && (
          <dl className="metars">
            {[from, to].map((ident) => (
              <MetarLine key={ident} ident={ident} report={metars[ident] ?? null} />
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}

function MetarLine({ ident, report }: { ident: string; report: MetarReport | null }) {
  const { t } = useTranslation();
  return (
    <>
      <dt>
        <code>{ident}</code>
      </dt>
      <dd>
        {report === null ? (
          <span className="muted">{t(CommonKey.legsMetarNone, { radius: MetarRadiusNm })}</span>
        ) : (
          <>
            {report.flightCategory !== null && (
              <span className={`flight-category ${report.flightCategory.toLowerCase()}`}>
                {report.flightCategory}
              </span>
            )}{' '}
            <code className="metar-raw">{report.raw}</code>
            {report.distanceNm > 0 && (
              <span className="muted">
                {' '}
                (
                {t(CommonKey.legsMetarNearest, {
                  station: report.station,
                  distance: report.distanceNm,
                })}
                )
              </span>
            )}
          </>
        )}
      </dd>
    </>
  );
}

function AirportFacts({ ident, title }: { ident: string; title: string }) {
  const { t, i18n } = useTranslation();
  const [airport, setAirport] = useState<AirportDetail>();
  const [about, setAbout] = useState<AirportAbout | 'loading' | 'failed'>('loading');

  useEffect(() => {
    let live = true;
    api.airport(ident).then(
      (found) => live && setAirport(found),
      () => undefined,
    );
    setAbout('loading');
    api.airportAbout(ident, i18n.language).then(
      (found) => live && setAbout(found),
      () => live && setAbout('failed'),
    );
    return () => {
      live = false;
    };
  }, [ident, i18n.language]);

  const runways = airport?.runways.filter((runway) => runway.kind !== 'helipad') ?? [];
  return (
    <section className="leg-section airport-facts">
      <h3 className="leg-section-title">{title}</h3>
      <h4>
        <code>{ident}</code> {airport?.name}
      </h4>
      {airport !== undefined && (
        <dl className="facts">
          <dt>{t(CommonKey.legsElevationLabel)}</dt>
          <dd>{t(CommonKey.legsFeetValue, { feet: Math.round(airport.elevationFeet) })}</dd>
          {runways.length > 0 && (
            <>
              <dt>{t(CommonKey.legsRunways)}</dt>
              <dd>
                {runways.map((runway) => (
                  <div key={runway.name}>
                    {t(CommonKey.legsRunway, {
                      name: runway.name,
                      length: Math.round(runway.lengthMeters),
                      width: Math.round(runway.widthMeters),
                      surface: t(runwaySurfaceKey(runway.surface)),
                    })}
                  </div>
                ))}
              </dd>
            </>
          )}
          {airport.frequencies.length > 0 && (
            <>
              <dt>{t(CommonKey.legsFrequencies)}</dt>
              <dd>
                {airport.frequencies
                  .map(
                    (frequency) =>
                      `${frequencyLabel(frequency)} ${frequency.megahertz.toFixed(FrequencyDecimals)}`,
                  )
                  .join(', ')}
              </dd>
            </>
          )}
          {chartLinks(airport).length > 0 && (
            <>
              <dt>{t(CommonKey.legsCharts)}</dt>
              <dd>
                <ChartLinks airport={airport} bare />
              </dd>
            </>
          )}
        </dl>
      )}
      {about === 'loading' && <p className="muted">{t(CommonKey.legsLookingUp)}</p>}
      {about === 'failed' && <p className="muted">{t(CommonKey.legsWikipediaFailed)}</p>}
      {typeof about === 'object' && (
        <>
          {about.airport !== null && <Extract extract={about.airport} />}
          {about.place !== null && <Extract extract={about.place} />}
          {(about.airport !== null || about.place !== null) && (
            <p className="muted small">{t(CommonKey.legsFromWikipedia)}</p>
          )}
        </>
      )}
    </section>
  );
}

function Extract({ extract }: { extract: WikipediaExtract }) {
  return (
    <p className="wiki-extract" lang={extract.language}>
      <a href={extract.url} target="_blank" rel="noreferrer">
        <strong>{extract.title}</strong>
      </a>
      {'. '}
      {extract.text}
    </p>
  );
}
