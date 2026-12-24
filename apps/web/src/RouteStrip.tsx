/**
 * The route strip (plan, section 22, ideas from AiROGUIDE, item 8): the
 * ground under an opened leg from the departure to the destination, the
 * planned altitude, and the leg's sights as ticks where they are passed,
 * with the highest ground named and a warning when the planned altitude
 * clears it by less than 1,000 ft, or does not clear it at all.
 */
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  SightLimit,
  TerrainSource,
  groundClearingFeet,
  pathPosition,
  type RouteStrip as Strip,
  type Sight,
} from '@xtour/core';
import { StripSize } from './route-strip.constants';
import type { Loading } from './LegSights';

/**
 * How the planned altitude stands against the highest ground: below it (a
 * leg into the hills), less than 1,000 ft over it, or
 * clear. `minimumFeet` is the lowest altitude that clears it, rounded up to
 * a hundred feet.
 */
export function terrainClearance(
  plannedFeet: number | undefined,
  highestFeet: number,
): { kind: 'below' | 'low'; minimumFeet: number } | { kind: 'clear' } {
  const minimumFeet = groundClearingFeet(highestFeet);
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

/**
 * How far along the strip a sight is passed; undefined when it is not. A
 * sight is told by the straight line from → to, a strip with waypoints
 * follows its own way.
 */
export function sightAlongNm(strip: Strip, sight: Sight): number | undefined {
  if (strip.path !== undefined) {
    const position = pathPosition(strip.path, sight);
    return position === undefined || position.offNm > SightLimit.corridorNm
      ? undefined
      : position.alongNm;
  }
  return sight.alongNm >= 0 && sight.alongNm <= strip.distanceNm ? sight.alongNm : undefined;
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
          .flatMap((sight) => {
            const alongNm = sightAlongNm(strip, sight);
            return alongNm === undefined ? [] : [{ sight, alongNm }];
          })
          .map(({ sight, alongNm }) => (
            <line
              key={sight.id}
              className="route-strip-sight"
              x1={x(alongNm)}
              x2={x(alongNm)}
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
