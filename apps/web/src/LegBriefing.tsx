/**
 * What a leg's details tell about its airports (as IVAO tour pages do for
 * each leg): the destination's elevation, runways and frequencies from the
 * airport database, the opening of its Wikipedia article and of the place it
 * serves, and on request the real-world METARs of both ends. Nothing here is
 * made up: what no source has is left out.
 */
import { useEffect, useState } from 'react';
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

export function LegBriefing({
  from,
  to,
  departureToo,
}: {
  from: string;
  to: string;
  departureToo: boolean;
}) {
  const { t } = useTranslation();
  const [metars, setMetars] = useState<MetarReports | 'loading' | 'failed'>();
  const idents = departureToo ? [from, to] : [to];

  const askMetars = () => {
    setMetars('loading');
    api.metars([from, to]).then(setMetars, () => setMetars('failed'));
  };

  return (
    <div className="leg-briefing">
      {idents.map((ident) => (
        <AirportFacts key={ident} ident={ident} />
      ))}
      <section className="leg-metar">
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

function AirportFacts({ ident }: { ident: string }) {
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
    <section className="airport-facts">
      <h4>
        <code>{ident}</code> {airport?.name}
      </h4>
      {airport !== undefined && (
        <ul className="facts">
          <li>{t(CommonKey.legsElevation, { feet: Math.round(airport.elevationFeet) })}</li>
          {runways.length > 0 && (
            <li>
              {t(CommonKey.legsRunways)}:{' '}
              {runways
                .map((runway) =>
                  t(CommonKey.legsRunway, {
                    name: runway.name,
                    length: Math.round(runway.lengthMeters),
                    width: Math.round(runway.widthMeters),
                    surface: t(runwaySurfaceKey(runway.surface)),
                  }),
                )
                .join('; ')}
            </li>
          )}
          {airport.frequencies.length > 0 && (
            <li>
              {t(CommonKey.legsFrequencies)}:{' '}
              {airport.frequencies
                .map(
                  (frequency) =>
                    `${frequencyLabel(frequency)} ${frequency.megahertz.toFixed(FrequencyDecimals)}`,
                )
                .join(', ')}
            </li>
          )}
        </ul>
      )}
      {airport !== undefined && <ChartLinks airport={airport} />}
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
