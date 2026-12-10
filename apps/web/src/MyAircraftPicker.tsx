/**
 * "My aircraft" field: the pilot's profiles first, then the bare classes.
 * The choice is one for the whole application; a profile brings its class.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { api } from './api-client';
import { aircraftClassGroups, aircraftClassSummary } from './aircraft-class-view';
import { AircraftClassKeys } from './generator-form';
import { useLengthUnit } from './length-unit';
import {
  choiceFromValue,
  choiceValue,
  resolveMyAircraft,
  type ListedProfile,
  type ResolvedAircraft,
} from './my-aircraft';
import { useMyAircraft } from './useMyAircraft';

export function MyAircraftPicker({
  onResolved,
  profilesOnly = false,
  revision,
  hint,
  className,
}: {
  /** Told the profile and class in use, now and whenever they change. */
  readonly onResolved: (resolved: ResolvedAircraft) => void;
  /** Profiles a plan can use only, no bare classes (the ferry planner). */
  readonly profilesOnly?: boolean;
  /** Changes when the profiles changed: they are read again. */
  readonly revision?: number | undefined;
  /** Under the field in place of what the class plans for. */
  readonly hint?: ReactNode;
  readonly className?: string | undefined;
}) {
  const { t } = useTranslation();
  const { unit } = useLengthUnit();
  const [choice, setChoice] = useMyAircraft();
  const [profiles, setProfiles] = useState<readonly ListedProfile[]>([]);

  const load = () =>
    api.aircraftProfiles().then(
      (answer) => setProfiles(answer.profiles),
      () => setProfiles([]),
    );
  useEffect(() => {
    void load();
  }, [revision]);

  const listed = profilesOnly
    ? profiles.filter((profile) => profile.missing.length === 0)
    : profiles;
  const resolved = useMemo(() => resolveMyAircraft(choice, profiles), [choice, profiles]);
  const usable =
    !profilesOnly || (resolved.profile !== undefined && resolved.profile.missing.length === 0);
  const value = usable ? choiceValue(choice, resolved) : '';

  useEffect(() => {
    onResolved(usable ? resolved : { profile: undefined, aircraftClass: resolved.aircraftClass });
    // onResolved is new on every render of the parent.
  }, [resolved, usable]);

  const className_ = t(AircraftClassKeys[resolved.aircraftClass]);
  return (
    <label className={['aircraft-field', className].filter(Boolean).join(' ')}>
      {t(CommonKey.myAircraftLabel)}{' '}
      <select
        value={value}
        onFocus={() => void load()}
        onChange={(event) => {
          const next = choiceFromValue(event.target.value, profiles);
          if (next !== undefined) setChoice(next);
        }}
      >
        {value === '' && (
          <option value="" disabled>
            {t(CommonKey.myAircraftPickProfile)}
          </option>
        )}
        {listed.length > 0 && (
          <optgroup label={t(CommonKey.myAircraftProfiles)}>
            {listed.map((profile) => (
              <option key={profile.id} value={`profile:${profile.id}`}>
                {profile.aircraftType === null
                  ? profile.name
                  : `${profile.name} · ${profile.aircraftType}`}
              </option>
            ))}
          </optgroup>
        )}
        {!profilesOnly &&
          aircraftClassGroups(t).map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.id} value={`class:${option.id}`}>
                  {option.text}
                </option>
              ))}
            </optgroup>
          ))}
      </select>
      <span className="field-hint">
        {resolved.profile !== undefined &&
          `${t(CommonKey.myAircraftClassOf, { name: className_ })} `}
        {hint ?? aircraftClassSummary(resolved.aircraftClass, unit, t)}
      </span>
    </label>
  );
}
