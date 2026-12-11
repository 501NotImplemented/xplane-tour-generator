/**
 * A leg's IFR route (plan, section 22): route field, cruise level,
 * departure, arrival and approach, and the AIRAC cycle of the data.
 */
import { CommonKey, levelText, type IfrRoute } from '@xtour/core';
import { useTranslation } from 'react-i18next';

const runwayName = (runway: string | null): string | null =>
  runway === null ? null : runway.replace(/^RW/, '');

export function LegIfrRoute({ route }: { route: IfrRoute }) {
  const { t } = useTranslation();
  const runway = (value: string | null) =>
    runwayName(value) === null ? [] : [t(CommonKey.ifrRunway, { runway: runwayName(value) })];
  const transition = (name: string | null) =>
    name === null ? [] : [t(CommonKey.ifrTransition, { name })];
  const departure = [
    ...runway(route.departureRunway),
    route.sid === null ? t(CommonKey.ifrNoSid) : `SID ${route.sid.name}`,
    ...transition(route.sid?.transition ?? null),
  ];
  const arrival = [
    route.star === null ? t(CommonKey.ifrNoStar) : `STAR ${route.star.name}`,
    ...transition(route.star?.transition ?? null),
    ...runway(route.arrivalRunway),
  ];
  const approach =
    route.approach === null
      ? [t(CommonKey.ifrNoApproach)]
      : [route.approach.label, ...transition(route.approach.transition)];
  return (
    <div className="leg-ifr">
      <p className="rule-heading">{t(CommonKey.ifrTitle)}</p>
      <dl>
        <dt>{t(CommonKey.ifrRoute)}</dt>
        <dd>
          <code>{route.routeString === 'DCT' ? t(CommonKey.ifrDirect) : route.routeString}</code>
        </dd>
        <dt>{t(CommonKey.ifrCruise)}</dt>
        <dd>
          {levelText(route.cruiseFeet)},{' '}
          {t(CommonKey.ifrDistance, { nm: Math.round(route.distanceNm) })}
        </dd>
        <dt>{t(CommonKey.ifrDeparture)}</dt>
        <dd>{departure.join(', ')}</dd>
        <dt>{t(CommonKey.ifrArrival)}</dt>
        <dd>{arrival.join(', ')}</dd>
        <dt>{t(CommonKey.ifrApproach)}</dt>
        <dd>{approach.join(', ')}</dd>
      </dl>
      {route.wind !== undefined && (
        <p className="hint">
          {[route.wind.departure, route.wind.arrival].some((report) => report !== null)
            ? t(CommonKey.ifrByWind, {
                reports: [route.wind.departure, route.wind.arrival]
                  .filter((report) => report !== null)
                  .join('; '),
              })
            : t(CommonKey.ifrNoWind)}
        </p>
      )}
      {route.cycle !== null && (
        <p className="hint">{t(CommonKey.ifrCycle, { cycle: route.cycle })}</p>
      )}
    </div>
  );
}
