/**
 * What a leg passes (Phase 8 brought forward): sights near the course from
 * Wikidata, and the VFR reporting points around its airports from openAIP.
 * Shown in an opened leg and on the booklet's leg cards; every entry links
 * to its source, and nothing is shown that no source has.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AirspaceSource,
  CommonKey,
  ReportingPointLimit,
  ReportingPointSource,
  SightDensity,
  SightLimit,
  type LegAirspaces,
  type LegReportingPoints,
  type RouteStrip as Strip,
  type Sight,
  sightLookText,
  sightStars,
} from '@xtour/core';
import { api } from './api-client';
import { RouteStripView } from './RouteStrip';
import { chooseSightDensity, useSightDensity } from './sight-density';
import {
  airspaceAlong,
  airspaceKind,
  airspaceLimits,
  formatCoordinates,
  reportingPointPlace,
  sightKind,
} from './sight-view';
import { NoMarks, setLegMarks } from './map/leg-marks';
import type { SightWaypointAction } from './sight-waypoint';

export type { SightWaypointAction } from './sight-waypoint';

const OpenAipSite = 'https://www.openaip.net';

export type Loading<T> = T | 'loading' | 'failed';

export function SightList({
  sights,
  distanceNm,
  heading,
  waypoint,
}: {
  /** null: an airport of the leg is unknown, so there is nothing to tell. */
  sights: Loading<readonly Sight[] | null>;
  distanceNm: number;
  heading: React.ReactNode;
  waypoint?: SightWaypointAction | undefined;
}) {
  const { t, i18n } = useTranslation();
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
        <ul className="sights">
          {sights.map((sight) => (
            <li key={sight.id}>
              <SightStarsMark sitelinks={sight.sitelinks} />
              <a href={sight.url} target="_blank" rel="noreferrer">
                {sight.name}
              </a>
              <span className="muted"> ({sightKind(sight, t)})</span>
              {waypoint !== undefined && (
                <>
                  {' '}
                  <button
                    type="button"
                    className="link small"
                    disabled={waypoint.busy === true}
                    aria-pressed={waypoint.isWaypoint(sight)}
                    onClick={() => waypoint.toggle(sight)}
                  >
                    {t(
                      waypoint.isWaypoint(sight)
                        ? CommonKey.sightsWaypointRemove
                        : CommonKey.sightsWaypointAdd,
                    )}
                  </button>
                </>
              )}
              <br />
              <span className="sight-look small muted">
                {sightLookText(sight, (key) => t(key), i18n.language)}
              </span>
            </li>
          ))}
        </ul>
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
                <strong>{point.name}</strong>{' '}
                <span className="figure">{formatCoordinates(point.latitude, point.longitude)}</span>
                {' — '}
                <span className="muted">{reportingPointPlace(point, t)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            <a href={OpenAipSite} target="_blank" rel="noreferrer">
              {t(CommonKey.vrpSource, {
                radius: ReportingPointLimit.aroundAirportNm,
                corridor: ReportingPointLimit.corridorNm,
              })}
            </a>
          </p>
        </>
      )}
    </section>
  );
}

export function AirspaceList({
  found,
  heading,
  from,
  distanceNm,
}: {
  found: Loading<LegAirspaces | null>;
  heading: React.ReactNode;
  from: string;
  distanceNm: number;
}) {
  const { t } = useTranslation();
  if (found === null) return null;
  return (
    <section className="leg-airspaces">
      {heading}
      {found === 'loading' ? (
        <p className="muted">{t(CommonKey.legsLookingUp)}</p>
      ) : found === 'failed' ? (
        <p className="muted">{t(CommonKey.airspaceFailed)}</p>
      ) : found.source === AirspaceSource.noKey ? (
        <p className="muted">{t(CommonKey.airspaceNoKey)}</p>
      ) : found.airspaces.length === 0 ? (
        <p className="muted">{t(CommonKey.airspaceNone)}</p>
      ) : (
        <>
          <ul className="airspaces">
            {found.airspaces.map((airspace, index) => (
              <li key={`${airspace.name}|${index}`}>
                <strong>{airspace.name}</strong>{' '}
                <span className="muted">({airspaceKind(airspace, t)})</span>{' '}
                <span className="figure airspace-limits">{airspaceLimits(airspace)}</span>
                {' — '}
                <span className="muted">{airspaceAlong(airspace, distanceNm, from, t)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            <a href={OpenAipSite} target="_blank" rel="noreferrer">
              {t(CommonKey.airspaceSource)}
            </a>
          </p>
        </>
      )}
    </section>
  );
}

const loaded = <T,>(value: Loading<T | null>): T | undefined =>
  value === 'loading' || value === 'failed' || value === null ? undefined : value;

/** Loads and shows what an opened leg passes, and puts it on the map. */
export function LegSights({
  from,
  to,
  distanceNm,
  plannedFeet,
  strip,
  waypoint,
}: {
  from: string;
  to: string;
  distanceNm: number;
  /** The leg's planned altitude for the route strip, ft; undefined: none. */
  plannedFeet?: number | undefined;
  /** The ground along the leg. */
  strip: Loading<Strip | null>;
  /** Sights can be made mandatory waypoints of the leg. */
  waypoint?: SightWaypointAction | undefined;
}) {
  const { t, i18n } = useTranslation();
  const [sights, setSights] = useState<Loading<readonly Sight[] | null>>('loading');
  const [points, setPoints] = useState<Loading<LegReportingPoints | null>>('loading');
  const [airspaces, setAirspaces] = useState<Loading<LegAirspaces | null>>('loading');
  const [mapKey] = useState(() => Symbol(`${from}-${to}`));
  const density = useSightDensity();

  useEffect(() => {
    let live = true;
    setSights('loading');
    setPoints('loading');
    setAirspaces('loading');
    if (distanceNm <= SightLimit.maxLegNm)
      api.legSights(from, to, i18n.language).then(
        (found) => live && setSights(found),
        () => live && setSights('failed'),
      );
    api.legReportingPoints(from, to).then(
      (found) => live && setPoints(found),
      () => live && setPoints('failed'),
    );
    api.legAirspaces(from, to).then(
      (found) => live && setAirspaces(found),
      () => live && setAirspaces('failed'),
    );
    return () => {
      live = false;
    };
  }, [from, to, distanceNm, i18n.language, density]);

  useEffect(() => {
    setLegMarks(mapKey, {
      sights: loaded(sights) ?? NoMarks.sights,
      ...(waypoint === undefined ? {} : { waypoint: { leg: `${from}–${to}`, action: waypoint } }),
      points: loaded(points)?.points ?? NoMarks.points,
      airspaces: loaded(airspaces)?.airspaces ?? NoMarks.airspaces,
    });
  }, [mapKey, sights, points, airspaces, waypoint, from, to]);
  useEffect(() => () => setLegMarks(mapKey, undefined), [mapKey]);

  return (
    <div className="leg-on-the-way">
      <RouteStripView
        strip={strip}
        from={from}
        to={to}
        heading={<h4>{t(CommonKey.terrainTitle)}</h4>}
        plannedFeet={plannedFeet}
        sights={loaded(sights) ?? []}
      />
      <SightList
        sights={sights}
        distanceNm={distanceNm}
        waypoint={waypoint}
        heading={
          <div className="sights-heading">
            <h4>{t(CommonKey.sightsTitle)}</h4>
            <SightDensityChoice density={density} />
          </div>
        }
      />
      <ReportingPointList found={points} heading={<h4>{t(CommonKey.vrpTitle)}</h4>} />
      <AirspaceList
        found={airspaces}
        heading={<h4>{t(CommonKey.airspaceTitle)}</h4>}
        from={from}
        distanceNm={distanceNm}
      />
    </div>
  );
}

const DensityKeys: Readonly<Record<SightDensity, CommonKey>> = {
  [SightDensity.fewer]: CommonKey.sightsFewer,
  [SightDensity.normal]: CommonKey.sightsNormal,
  [SightDensity.more]: CommonKey.sightsMore,
};

/** "Fewer · Normal · More": how many sights every leg shows. */
function SightDensityChoice({ density }: { readonly density: SightDensity }) {
  const { t } = useTranslation();
  return (
    <div className="segmented small" role="group" aria-label={t(CommonKey.sightsDensity)}>
      {Object.values(SightDensity).map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={density === choice}
          onClick={() => void chooseSightDensity(choice).catch(() => undefined)}
        >
          {t(DensityKeys[choice])}
        </button>
      ))}
    </div>
  );
}

const StarGlyph = '★';

/** How well known a sight is, by the Wikipedias that write about it: 0 to 3 stars. */
export function SightStarsMark({ sitelinks }: { readonly sitelinks: number }) {
  const { t } = useTranslation();
  const count = sightStars(sitelinks);
  if (count === 0) return null;
  const label = t(CommonKey.sightsStars, { count, sitelinks });
  return (
    <span className="sight-stars" title={label} aria-label={label}>
      {StarGlyph.repeat(count)}{' '}
    </span>
  );
}
