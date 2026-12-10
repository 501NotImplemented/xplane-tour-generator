/**
 * The pilot's aircraft from Little Navmap on a tour's page: what the
 * runways are checked against (its .lnmperf: runway length and type,
 * cruise speed), and the buttons to take it, update it or stop checking.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type TourAircraftPerformance } from '@xtour/core';
import { runwayNeedText } from './generator-form';

export function LnmAircraft({
  performance,
  busy,
  onChange,
}: {
  readonly performance: TourAircraftPerformance | undefined;
  readonly busy: boolean;
  readonly onChange: (change: 'littleNavmap' | null) => void;
}) {
  const { t } = useTranslation();
  if (performance === undefined) {
    return (
      <p className="lnm-aircraft">
        <span className="muted">{t(CommonKey.toursLnmAircraftNone)}</span>{' '}
        <button type="button" disabled={busy} onClick={() => onChange('littleNavmap')}>
          {t(CommonKey.toursLnmAircraftTake)}
        </button>
      </p>
    );
  }
  const cruise =
    performance.cruiseKts === null
      ? ''
      : `, ${t(CommonKey.toursLnmAircraftCruise, { kts: Math.round(performance.cruiseKts) })}`;
  return (
    <p className="lnm-aircraft">
      {t(CommonKey.toursLnmAircraft, {
        name: performance.name,
        file: performance.fileName ?? '.lnmperf',
        need: runwayNeedText(performance.runwayType, performance.minRunwayMeters, t),
      })}
      {cruise}{' '}
      <button type="button" disabled={busy} onClick={() => onChange('littleNavmap')}>
        {t(CommonKey.toursLnmAircraftRefresh)}
      </button>{' '}
      <button type="button" disabled={busy} onClick={() => onChange(null)}>
        {t(CommonKey.toursLnmAircraftDrop)}
      </button>
    </p>
  );
}
