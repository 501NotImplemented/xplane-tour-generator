/**
 * The pilot's aircraft on a tour's page: what the runways are checked
 * against (a .lnmperf: runway length and type, cruise speed), picked from
 * the aircraft profiles or taken from Little Navmap, and the buttons to
 * update it or stop checking.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type AircraftProfile, type TourAircraftPerformance } from '@xtour/core';
import { api, type AircraftPerformanceChoice } from './api-client';
import { runwayNeedText } from './generator-form';

/** The profiles to pick from: those of the profile folder and those kept here. */
function ProfilePicker({
  busy,
  onPick,
}: {
  readonly busy: boolean;
  readonly onPick: (profileId: string) => void;
}) {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<readonly AircraftProfile[]>([]);
  useEffect(() => {
    api.aircraftProfiles().then(
      (answer) => setProfiles(answer.profiles),
      () => undefined,
    );
  }, []);
  if (profiles.length === 0) return null;
  return (
    <label className="profile-picker">
      <span>{t(CommonKey.toursLnmAircraftProfile)}</span>{' '}
      <select
        value=""
        disabled={busy}
        onChange={(event) => {
          if (event.target.value !== '') onPick(event.target.value);
        }}
      >
        <option value="">{t(CommonKey.toursLnmAircraftPick)}</option>
        {[...profiles]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.aircraftType === null
                ? profile.name
                : `${profile.name} (${profile.aircraftType})`}
            </option>
          ))}
      </select>
    </label>
  );
}

export function LnmAircraft({
  performance,
  busy,
  onChange,
  readOnly = false,
}: {
  readonly performance: TourAircraftPerformance | undefined;
  readonly busy: boolean;
  readonly onChange?: (change: AircraftPerformanceChoice) => void;
  /** On the overview: what is checked, without the buttons. */
  readonly readOnly?: boolean;
}) {
  const { t } = useTranslation();
  if (performance === undefined && readOnly) {
    return <p className="lnm-aircraft muted">{t(CommonKey.toursLnmAircraftUnchecked)}</p>;
  }
  if (performance === undefined) {
    return (
      <p className="lnm-aircraft">
        <span className="muted">{t(CommonKey.toursLnmAircraftNone)}</span>{' '}
        <ProfilePicker busy={busy} onPick={(profileId) => onChange?.({ profileId })} />{' '}
        <button type="button" disabled={busy} onClick={() => onChange?.('littleNavmap')}>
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
      {cruise}
      {!readOnly && (
        <>
          {' '}
          <ProfilePicker busy={busy} onPick={(profileId) => onChange?.({ profileId })} />{' '}
          <button type="button" disabled={busy} onClick={() => onChange?.('littleNavmap')}>
            {t(CommonKey.toursLnmAircraftRefresh)}
          </button>{' '}
          <button type="button" disabled={busy} onClick={() => onChange?.(null)}>
            {t(CommonKey.toursLnmAircraftDrop)}
          </button>
        </>
      )}
    </p>
  );
}
