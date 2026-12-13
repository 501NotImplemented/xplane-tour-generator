/**
 * The route strip (plan, section 22, ideas from AiROGUIDE, item 8): the
 * ground under an opened leg from the departure to the destination, the
 * planned altitude, and the leg's sights as ticks where they are passed,
 * with the highest ground named and a warning when the planned altitude
 * clears it by less than 1,000 ft, or does not clear it at all.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, TerrainSource, type RouteStrip as Strip, type Sight } from '@xtour/core';
import { api } from './api-client';
import { StripSize } from './route-strip.constants';
import type { Loading } from './LegSights';

const RoundUpFeet = 100;

/**
 * How the planned altitude stands against the highest ground: below it (a
 * leg into the hills), less than `StripSize.clearanceFeet` over it, or
 * clear. `minimumFeet` is the lowest altitude that clears it, rounded up to
 * a hundred feet.
 */
export function terrainClearance(
  plannedFeet: number | undefined,
  highestFeet: number,
): { kind: 'below' | 'low'; minimumFeet: number } | { kind: 'clear' } {
  const minimumFeet =
    Math.ceil((highestFeet + StripSize.clearanceFeet) / RoundUpFeet) * RoundUpFeet;
  if (plannedFeet === undefined || plannedFeet >= minimumFeet) return { kind: 'clear' };
  return { kind: plannedFeet <= highestFeet ? 'below' : 'low', minimumFeet };
}

/** The ground as a closed outline, and where a height lies in the drawing. */
export function stripShape(strip: Strip, plannedFeet: number | undefined) {
  const top =
    Math.max(StripSize.minTopFeet, strip.highest.elevationFeet, plannedFeet ?? 0) *
    StripSize.headRoom;
  const x = (alongNm: number) =>
    strip.distanceNm > 0 ? (alongNm / strip.distanceNm) * StripSize.width : 0;
  const y = (feet: number) => StripSize.height - (feet / top) * StripSize.height;
  const outline = strip.samples
    .map((sample) => `L${Math.round(x(sample.alongNm))} ${Math.round(y(sample.elevationFeet))}`)
    .join('');
  return { path: `M0 ${StripSize.height}${outline}L${StripSize.width} ${StripSize.height}Z`, x, y };
}

export function RouteStrip({
  from,
  to,
  distanceNm,
  plannedFeet,
  sights,
}: {
  readonly from: string;
  readonly to: string;
  readonly distanceNm: number;
  readonly plannedFeet: number | undefined;
  readonly sights: readonly Sight[];
}) {
  const { t } = useTranslation();
  const [strip, setStrip] = useState<Loading<Strip | null>>('loading');
  useEffect(() => {
    let live = true;
    setStrip('loading');
    api.legTerrain(from, to).then(
      (found) => live && setStrip(found),
      () => live && setStrip('failed'),
    );
    return () => {
      live = false;
    };
  }, [from, to, distanceNm]);

  return (
    <RouteStripView
      strip={strip}
      from={from}
      to={to}
      plannedFeet={plannedFeet}
      sights={sights}
      heading={<h4>{t(CommonKey.terrainTitle)}</h4>}
    />
  );
}

/** The strip once loaded; nothing while loading or for a leg without one. */
export function RouteStripView({
  strip,
  from,
  to,
  plannedFeet,
  sights,
  heading,
}: {
  readonly strip: Loading<Strip | null>;
  readonly from: string;
  readonly to: string;
  readonly plannedFeet: number | undefined;
  readonly sights: readonly Sight[];
  readonly heading: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (strip === 'loading' || strip === null) return null;
  if (strip === 'failed') return <p className="muted small">{t(CommonKey.terrainFailed)}</p>;
  const { path, x, y } = stripShape(strip, plannedFeet);
  const clearance = terrainClearance(plannedFeet, strip.highest.elevationFeet);
  const low = clearance.kind !== 'clear';
  return (
    <section className="route-strip">
      {heading}
      <svg
        viewBox={`0 0 ${StripSize.width} ${StripSize.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={t(CommonKey.terrainTitle)}
      >
        <path className="route-strip-ground" d={path} />
        {plannedFeet !== undefined && (
          <line
            className={low ? 'route-strip-planned low' : 'route-strip-planned'}
            x1={0}
            x2={StripSize.width}
            y1={y(plannedFeet)}
            y2={y(plannedFeet)}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {sights
          .filter((sight) => sight.alongNm >= 0 && sight.alongNm <= strip.distanceNm)
          .map((sight) => (
            <line
              key={sight.id}
              className="route-strip-sight"
              x1={x(sight.alongNm)}
              x2={x(sight.alongNm)}
              y1={0}
              y2={StripSize.tickHeight}
              vectorEffect="non-scaling-stroke"
            >
              <title>{sight.name}</title>
            </line>
          ))}
      </svg>
      <p className="route-strip-ends muted small">
        <span>{from}</span>
        <span>{to}</span>
      </p>
      <p className="small">
        {t(CommonKey.terrainHighest, {
          feet: strip.highest.elevationFeet,
          distance: Math.round(strip.highest.alongNm),
          count: Math.round(strip.highest.alongNm),
          from,
        })}
        {plannedFeet !== undefined && ` ${t(CommonKey.terrainPlanned, { feet: plannedFeet })}`}
      </p>
      {clearance.kind !== 'clear' && (
        <p className="warning-text small" role="alert">
          {t(clearance.kind === 'below' ? CommonKey.terrainBelow : CommonKey.terrainLow, {
            feet: clearance.minimumFeet,
          })}
        </p>
      )}
      <p className="muted small">
        {t(CommonKey.terrainSource)}{' '}
        <a href={TerrainSource.url} target="_blank" rel="noreferrer">
          {TerrainSource.name}
        </a>
      </p>
    </section>
  );
}
