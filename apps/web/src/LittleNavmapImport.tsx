/**
 * A tour from flight plan files: the user picks Little Navmap `.lnmpln`,
 * X-Plane `.fms` or GPX files (one leg each), puts them in the order they
 * are flown, chooses the aircraft class, and the server works the route out
 * again.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  CommonKey,
  PlanFileExtensions,
  PlanFileMaxBytes,
  TourLimit,
  type Tour,
} from '@xtour/core';
import { api, type ImportWarning } from './api-client';
import { errorText } from './error-text';
import { AircraftClassKeys } from './generator-form';

interface PickedPlan {
  readonly name: string;
  readonly text: string;
}

export function LittleNavmapImport({
  onImported,
  onError,
}: {
  readonly onImported: (tour: Tour, warnings: readonly ImportWarning[]) => void;
  readonly onError: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [plans, setPlans] = useState<readonly PickedPlan[]>([]);
  const [aircraftClass, setAircraftClass] = useState<AircraftClassId>(AircraftClassId.lightPiston);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const pick = async (files: readonly File[]): Promise<void> => {
    const tooLarge = files.find((file) => file.size > PlanFileMaxBytes);
    if (tooLarge !== undefined) {
      onError(t(CommonKey.lnmImportTooLarge, { file: tooLarge.name }));
      return;
    }
    const read = await Promise.all(
      files.map(async (file) => ({ name: file.name, text: await file.text() })),
    );
    setPlans(
      read
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .slice(0, TourLimit.maxStops),
    );
  };

  const move = (index: number, by: number): void => {
    const next = [...plans];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(index + by, 0, moved);
    setPlans(next);
  };

  const submit = async (): Promise<void> => {
    setBusy(true);
    try {
      const result = await api.importLnmpln({
        plans,
        aircraftClass,
        ...(name.trim() === '' ? {} : { name: name.trim() }),
      });
      setPlans([]);
      setName('');
      onImported(result.tour, result.warnings);
    } catch (failure) {
      onError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <label className="file-button" title={t(CommonKey.lnmImportHint)}>
        {t(CommonKey.lnmImport)}
        <input
          type="file"
          accept={PlanFileExtensions.join(',')}
          multiple
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = '';
            if (files.length > 0) void pick(files);
          }}
        />
      </label>
      {plans.length > 0 && (
        <form
          className="lnm-import"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p className="muted small">{t(CommonKey.lnmImportOrder)}</p>
          <ol>
            {plans.map((plan, index) => (
              <li key={`${plan.name}-${index}`}>
                {plan.name}{' '}
                <button
                  type="button"
                  className="link"
                  disabled={busy || index === 0}
                  aria-label={t(CommonKey.lnmImportUp, { file: plan.name })}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="link"
                  disabled={busy || index === plans.length - 1}
                  aria-label={t(CommonKey.lnmImportDown, { file: plan.name })}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
          <label>
            {t(CommonKey.generatorAircraft)}{' '}
            <select
              value={aircraftClass}
              onChange={(event) => setAircraftClass(event.target.value as AircraftClassId)}
            >
              {Object.values(AircraftClassId).map((id) => (
                <option key={id} value={id}>
                  {t(AircraftClassKeys[id])}
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            {t(CommonKey.lnmImportName)}{' '}
            <input
              value={name}
              maxLength={TourLimit.maxNameLength}
              placeholder={t(CommonKey.lnmImportNameHint)}
              onChange={(event) => setName(event.target.value)}
            />
          </label>{' '}
          <button type="submit" className="primary" disabled={busy}>
            {t(CommonKey.lnmImportSubmit, { count: plans.length })}
          </button>{' '}
          <button type="button" disabled={busy} onClick={() => setPlans([])}>
            {t(CommonKey.dialogCancel)}
          </button>
        </form>
      )}
    </>
  );
}
