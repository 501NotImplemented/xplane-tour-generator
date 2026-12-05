/**
 * What a leg passes (Phase 8 brought forward): sights near the course from
 * Wikidata, and the VFR reporting points around its airports from openAIP.
 * Shown in an opened leg and on the booklet's leg cards; every entry links
 * to its source, and nothing is shown that no source has.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  ReportingPointLimit,
  ReportingPointSource,
  SightLimit,
  type LegReportingPoints,
  type Sight,
} from '@xtour/core';
import { api } from './api-client';
import { reportingPointPlace, sightPlace } from './sight-view';

const OpenAipSite = 'https://www.openaip.net';

export type Loading<T> = T | 'loading' | 'failed';

export function SightList({
  sights,
  from,
  distanceNm,
  heading,
}: {
  /** null: an airport of the leg is unknown, so there is nothing to tell. */
  sights: Loading<readonly Sight[] | null>;
  from: string;
  distanceNm: number;
  heading: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (sights === null) return null;
  return (
    <section className="leg-sights">
      {heading}
      {distanceNm > SightLimit.maxLegNm ? (
        <p className="muted">{t(CommonKey.sightsTooLong, { distance: SightLimit.maxLegNm })}</p>
      ) : sights === 'loading' ? (
        <p className="muted">{t(CommonKey.sightsLookingUp)}</p>
      ) : sights === 'failed' ? (
        <p className="muted">{t(CommonKey.sightsFailed)}</p>
      ) : sights.length === 0 ? (
        <p className="muted">{t(CommonKey.sightsNone, { corridor: SightLimit.corridorNm })}</p>
      ) : (
        <>
          <ul className="sights">
            {sights.map((sight) => (
              <li key={sight.id}>
                <a href={sight.url} target="_blank" rel="noreferrer">
                  {sight.name}
                </a>
                {' — '}
                <span className="muted">{sightPlace(sight, from, t)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            {t(CommonKey.sightsSource, { corridor: SightLimit.corridorNm })}
          </p>
        </>
      )}
    </section>
  );
}

export function ReportingPointList({
  found,
  heading,
}: {
  found: Loading<LegReportingPoints | null>;
  heading: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (found === null) return null;
  return (
    <section className="leg-vrps">
      {heading}
      {found === 'loading' ? (
        <p className="muted">{t(CommonKey.legsLookingUp)}</p>
      ) : found === 'failed' ? (
        <p className="muted">{t(CommonKey.vrpFailed)}</p>
      ) : found.source === ReportingPointSource.noKey ? (
        <p className="muted">{t(CommonKey.vrpNoKey)}</p>
      ) : found.points.length === 0 ? (
        <p className="muted">{t(CommonKey.vrpNone)}</p>
      ) : (
        <>
          <ul className="vrps">
            {found.points.map((point) => (
              <li key={`${point.name}|${point.latitude}|${point.longitude}`}>
                <strong>{point.name}</strong>
                {' — '}
                <span className="muted">{reportingPointPlace(point, t)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            <a href={OpenAipSite} target="_blank" rel="noreferrer">
              {t(CommonKey.vrpSource, { radius: ReportingPointLimit.aroundAirportNm })}
            </a>
          </p>
        </>
      )}
    </section>
  );
}

/** Loads and shows both for an opened leg. */
export function LegSights({
  from,
  to,
  distanceNm,
}: {
  from: string;
  to: string;
  distanceNm: number;
}) {
  const { t, i18n } = useTranslation();
  const [sights, setSights] = useState<Loading<readonly Sight[] | null>>('loading');
  const [points, setPoints] = useState<Loading<LegReportingPoints | null>>('loading');

  useEffect(() => {
    let live = true;
    setSights('loading');
    setPoints('loading');
    if (distanceNm <= SightLimit.maxLegNm)
      api.legSights(from, to, i18n.language).then(
        (found) => live && setSights(found),
        () => live && setSights('failed'),
      );
    api.legReportingPoints(from, to).then(
      (found) => live && setPoints(found),
      () => live && setPoints('failed'),
    );
    return () => {
      live = false;
    };
  }, [from, to, distanceNm, i18n.language]);

  return (
    <div className="leg-on-the-way">
      <SightList
        sights={sights}
        from={from}
        distanceNm={distanceNm}
        heading={<h4>{t(CommonKey.sightsTitle)}</h4>}
      />
      <ReportingPointList found={points} heading={<h4>{t(CommonKey.vrpTitle)}</h4>} />
    </div>
  );
}
