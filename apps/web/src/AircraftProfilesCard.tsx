/**
 * The pilot's aircraft performance profiles for ferry flights (plan,
 * Phase 9, slice 1): import a Little Navmap `.lnmperf` file, or type the
 * values. Nothing is filled in: an empty value stays missing, and each
 * profile says what a ferry plan still needs.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  CommonKey,
  FuelUnit,
  PerformanceSource,
  type AircraftPerformance,
  type AircraftProfile,
  type RequiredPerformance,
  profileClass,
  type AircraftClassId,
} from '@xtour/core';
import { api } from './api-client';
import { aircraftClassGroups } from './aircraft-class-view';
import { AircraftClassKeys } from './generator-form';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import {
  emptyProfileDraft,
  profileDraft,
  profileFromDraft,
  type ProfileDraft,
} from './aircraft-profile-view';

type ListedProfile = AircraftProfile & { readonly missing: readonly RequiredPerformance[] };

const MissingKeys: Readonly<Record<RequiredPerformance, CommonKey>> = {
  usableFuel: CommonKey.profilesUsableFuel,
  cruiseSpeed: CommonKey.profilesCruiseSpeed,
  cruiseFuelFlow: CommonKey.profilesCruiseFuelFlow,
};

/** `onChanged`: a profile was added, changed or removed. */
export function AircraftProfilesCard({ onChanged }: { readonly onChanged?: () => void }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [profiles, setProfiles] = useState<readonly ListedProfile[]>();
  const [unreadable, setUnreadable] = useState(0);
  const [editing, setEditing] = useState<{ id?: string; draft: ProfileDraft }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const reload = () =>
    api.aircraftProfiles().then(
      (answer) => {
        setProfiles(answer.profiles);
        setUnreadable(answer.unreadable);
      },
      (failure: unknown) => setError(errorText(failure, t)),
    );
  useEffect(() => {
    void reload();
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      await reload();
      onChanged?.();
    } catch (failure) {
      setError(t(CommonKey.profilesFailed, { reason: errorText(failure, t) }));
    } finally {
      setBusy(false);
    }
  };

  const importFile = (file: File) =>
    run(async () => api.importLnmPerf({ fileName: file.name, text: await file.text() }));

  const save = () => {
    if (editing === undefined) return;
    const profile: AircraftPerformance = profileFromDraft(editing.draft);
    void run(async () => {
      await api.saveAircraftProfile(
        editing.id === undefined ? { profile } : { id: editing.id, profile },
      );
      setEditing(undefined);
    });
  };

  return (
    <section className="card aircraft-profiles">
      <h2>{t(CommonKey.profilesTitle)}</h2>
      <p className="muted small">{t(CommonKey.profilesIntro)}</p>
      {profiles !== undefined && profiles.length === 0 && (
        <p className="muted">{t(CommonKey.profilesNone)}</p>
      )}
      <ul className="profile-list">
        {(profiles ?? []).map((profile) => (
          <li key={profile.id}>
            <strong>{profile.name}</strong>{' '}
            {profile.source === PerformanceSource.littleNavmap && profile.fileName !== null && (
              <span className="muted">
                {t(CommonKey.profilesFromFile, { file: profile.fileName })}
              </span>
            )}
            {profile.fromFolder === true && (
              <span className="muted"> · {t(CommonKey.profilesFromFolder)}</span>
            )}
            <div className="muted">{summary(profile, t)}</div>
            {profile.missing.length > 0 && (
              <div className="warning-text">
                {t(CommonKey.profilesMissing, {
                  values: profile.missing.map((value) => t(MissingKeys[value])).join(', '),
                })}
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                // A folder's profile follows its file: changes make a copy kept here.
                setEditing(
                  profile.fromFolder === true
                    ? { draft: profileDraft(profile) }
                    : { id: profile.id, draft: profileDraft(profile) },
                )
              }
            >
              {t(profile.fromFolder === true ? CommonKey.profilesCopy : CommonKey.profilesEdit)}
            </button>
            {profile.fromFolder !== true && (
              <>
                {' '}
                <button
                  type="button"
                  disabled={busy}
                  className="danger-quiet"
                  onClick={() =>
                    void confirm({
                      message: t(CommonKey.profilesRemoveConfirm, { name: profile.name }),
                      action: t(CommonKey.profilesRemove),
                      danger: true,
                    }).then((ok) => {
                      if (ok) void run(() => api.removeAircraftProfile(profile.id));
                    })
                  }
                >
                  {t(CommonKey.profilesRemove)}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <p>
        <label className="file-button">
          {t(CommonKey.profilesImport)}{' '}
          <input
            type="file"
            accept=".lnmperf"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file !== undefined) void importFile(file);
            }}
          />
        </label>
      </p>
      <p className="muted small">{t(CommonKey.profilesImportHint)}</p>
      <p className="muted small">{t(CommonKey.profilesFolderHint)}</p>
      {unreadable > 0 && (
        <p className="warning-text">{t(CommonKey.profilesUnreadable, { count: unreadable })}</p>
      )}
      {editing === undefined ? (
        <p>
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing({ draft: emptyProfileDraft() })}
          >
            {t(CommonKey.profilesAdd)}
          </button>
        </p>
      ) : (
        <ProfileForm
          draft={editing.draft}
          busy={busy}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onSave={save}
          onCancel={() => setEditing(undefined)}
        />
      )}
      {error !== undefined && <p className="error">{error}</p>}
    </section>
  );
}

function summary(profile: AircraftProfile, t: TFunction): string {
  const unknown = t(CommonKey.profilesUnknown);
  const unit = profile.fuelUnit === FuelUnit.gallons ? 'gal' : 'lbs';
  const fuel = profile.usableFuel === null ? unknown : `${profile.usableFuel} ${unit}`;
  return t(CommonKey.profilesSummary, {
    aircraftClass: t(AircraftClassKeys[profileClass(profile)]),
    type: profile.aircraftType ?? unknown,
    fuel,
    speed: profile.cruise.speedKts ?? unknown,
    flow:
      profile.cruise.fuelFlowPerHour === null
        ? unknown
        : `${profile.cruise.fuelFlowPerHour} ${unit}`,
  });
}

function ProfileForm({
  draft,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  draft: ProfileDraft;
  busy: boolean;
  onChange: (draft: ProfileDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const field = (key: keyof ProfileDraft, label: CommonKey, numeric = true) => (
    <label>
      <span>{t(label)}</span>
      <input
        value={String(draft[key])}
        inputMode={numeric ? 'decimal' : 'text'}
        onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
      />
    </label>
  );
  return (
    <form
      className="profile-form stacked-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      {field('name', CommonKey.profilesName, false)}
      {field('aircraftType', CommonKey.profilesType, false)}
      <label>
        <span>{t(CommonKey.profilesFuelUnit)}</span>
        <select
          value={draft.fuelUnit}
          onChange={(event) => onChange({ ...draft, fuelUnit: event.target.value as FuelUnit })}
        >
          <option value={FuelUnit.pounds}>{t(CommonKey.profilesPounds)}</option>
          <option value={FuelUnit.gallons}>{t(CommonKey.profilesGallons)}</option>
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.jetFuel}
          onChange={(event) => onChange({ ...draft, jetFuel: event.target.checked })}
        />
        <span>{t(CommonKey.profilesJetFuel)}</span>
      </label>
      <label>
        <span>{t(CommonKey.profilesClass)}</span>
        <select
          value={draft.aircraftClass}
          onChange={(event) =>
            onChange({ ...draft, aircraftClass: event.target.value as AircraftClassId | '' })
          }
        >
          <option value="">{t(CommonKey.profilesClassGuess)}</option>
          {aircraftClassGroups(t).map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.text}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {field('usableFuel', CommonKey.profilesUsableFuel)}
      {field('taxiFuel', CommonKey.profilesTaxiFuel)}
      {field('cruiseSpeed', CommonKey.profilesCruiseSpeed)}
      {field('cruiseFuelFlow', CommonKey.profilesCruiseFuelFlow)}
      <p>
        <button type="submit" className="primary" disabled={busy || draft.name.trim() === ''}>
          {t(CommonKey.profilesSave)}
        </button>{' '}
        <button type="button" onClick={onCancel}>
          {t(CommonKey.profilesCancel)}
        </button>
      </p>
    </form>
  );
}
