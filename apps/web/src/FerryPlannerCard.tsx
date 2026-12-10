/**
 * The ferry planner (plan, Phase 9, slice 3): from, to, an aircraft
 * profile and the reserve; the plan comes back with its legs, stops,
 * alternates and the Ferry Flight Briefing, drawn on the map, and can be
 * saved as a one-way tour.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  CommonKey,
  FerryDefaults,
  FerryLimit,
  type FerryPlanView,
} from '@xtour/core';
import { AirportPicker } from './AirportPicker';
import { api } from './api-client';
import { MyAircraftPicker } from './MyAircraftPicker';
import { errorText } from './error-text';
import { ferryMarkdown, ferryRoute } from './ferry-view';
import { Markdown } from './MarkdownText';
import type { DrawnRoute } from './map/route-layers';

/** `profilesVersion` changes when the profiles card changed a profile: they are read again. */
export function FerryPlannerCard({
  onShow,
  profilesVersion = 0,
  onOpenProfiles,
}: {
  readonly onShow: (route: DrawnRoute | undefined) => void;
  readonly profilesVersion?: number;
  /** Opens the Aircraft profiles section. */
  readonly onOpenProfiles: () => void;
}) {
  const { t } = useTranslation();
  // How many profiles a plan can use: none, and the form gives way to a pointer.
  const [readyCount, setReadyCount] = useState<number>();
  useEffect(() => {
    api.aircraftProfiles().then(
      (answer) =>
        setReadyCount(answer.profiles.filter((profile) => profile.missing.length === 0).length),
      () => setReadyCount(0),
    );
  }, [profilesVersion]);
  const [departure, setDeparture] = useState('');
  const [destination, setDestination] = useState('');
  const [profileId, setProfileId] = useState('');
  const [aircraftClass, setAircraftClass] = useState<AircraftClassId>(AircraftClassId.lightPiston);
  const [reserveMinutes, setReserveMinutes] = useState<number>(FerryDefaults.reserveMinutes);
  const [reservePercent, setReservePercent] = useState<number>(FerryDefaults.reservePercent);
  const [crewDayHours, setCrewDayHours] = useState<number>(FerryDefaults.crewDayHours);
  const [plan, setPlan] = useState<FerryPlanView>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();

  useEffect(() => () => onShow(undefined), [onShow]);

  const request = {
    departure: departure.trim().toUpperCase(),
    destination: destination.trim().toUpperCase(),
    profileId,
    aircraftClass,
    reserveMinutes,
    reservePercent,
    crewDayHours,
  };

  const planFerry = async () => {
    setBusy(true);
    setError(undefined);
    setSaved(undefined);
    try {
      const answer = await api.planFerry(request);
      setPlan(answer);
      setName(`${answer.departure.ident} – ${answer.destination.ident} (${answer.profile.name})`);
      onShow(ferryRoute(answer));
    } catch (failure) {
      setPlan(undefined);
      onShow(undefined);
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const tour = await api.saveFerry({ ...request, name: name.trim() });
      setSaved(t(CommonKey.ferrySaved, { name: tour.name }));
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const number = (
    value: number,
    set: (next: number) => void,
    min: number,
    max: number,
    label: CommonKey,
  ) => (
    <label>
      <span>{t(label)}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => set(Number(event.target.value))}
      />
    </label>
  );

  return (
    <section className="card ferry-planner">
      <h2>{t(CommonKey.ferryPlannerTitle)}</h2>
      <p className="muted small">{t(CommonKey.ferryPlannerIntro)}</p>
      {readyCount === 0 ? (
        <p className="muted">
          {t(CommonKey.ferryNoProfile)}{' '}
          <button type="button" className="link" onClick={onOpenProfiles}>
            {t(CommonKey.ferryOpenProfiles)}
          </button>
        </p>
      ) : (
        <form
          className="ferry-form stacked-form"
          onSubmit={(event) => {
            event.preventDefault();
            void planFerry();
          }}
        >
          <label>
            <span>{t(CommonKey.ferryDeparture)}</span>
            <AirportPicker value={departure} onChange={setDeparture} />
          </label>
          <label>
            <span>{t(CommonKey.ferryDestination)}</span>
            <AirportPicker value={destination} onChange={setDestination} />
          </label>
          <MyAircraftPicker
            className="ferry-wide"
            profilesOnly
            revision={profilesVersion}
            onResolved={(resolved) => {
              setProfileId(resolved.profile?.id ?? '');
              setAircraftClass(resolved.aircraftClass);
            }}
            hint={
              <>
                {t(CommonKey.ferryProfilesHint)}{' '}
                <button type="button" className="link" onClick={onOpenProfiles}>
                  {t(CommonKey.ferryOpenProfiles)}
                </button>
              </>
            }
          />
          {number(
            reserveMinutes,
            setReserveMinutes,
            0,
            FerryLimit.maxReserveMinutes,
            CommonKey.ferryReserveMinutes,
          )}
          {number(
            reservePercent,
            setReservePercent,
            0,
            FerryLimit.maxReservePercent,
            CommonKey.ferryReservePercent,
          )}
          {number(
            crewDayHours,
            setCrewDayHours,
            FerryLimit.minCrewDayHours,
            FerryLimit.maxCrewDayHours,
            CommonKey.ferryCrewDayHours,
          )}
          <p>
            <button
              type="submit"
              className="primary"
              disabled={
                busy || request.departure === '' || request.destination === '' || profileId === ''
              }
            >
              {busy ? t(CommonKey.ferryPlanning) : t(CommonKey.ferryPlan)}
            </button>
          </p>
        </form>
      )}
      {error !== undefined && <p className="error">{error}</p>}
      {plan !== undefined && (
        <>
          <h3>{t(CommonKey.ferryBriefingTitle)}</h3>
          <Markdown text={ferryMarkdown(plan, t)} headingBase={3} />
          <p>
            <label>
              <span>{t(CommonKey.ferryName)}</span>{' '}
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>{' '}
            <button type="button" disabled={busy || name.trim() === ''} onClick={() => void save()}>
              {t(CommonKey.ferrySave)}
            </button>
          </p>
          {saved !== undefined && <p className="installed">{saved}</p>}
        </>
      )}
    </section>
  );
}
