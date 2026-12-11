/**
 * Cycling grand tour routes (plan, section 22): pick a race edition and
 * an aircraft class; each stage becomes a leg between the airports
 * nearest its start and finish towns, with the stage's climbs to fly
 * over. Stages only as the organiser published them, with the source.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AircraftClassId, CommonKey } from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import { api, type CyclingEditionSummary, type CyclingTourPreview } from './api-client';
import { errorText } from './error-text';
import type { DrawnRoute } from './map/route-layers';

function previewRoute(preview: CyclingTourPreview): DrawnRoute {
  const first = preview.legs[0]?.from;
  return {
    airports: [...(first === undefined ? [] : [first]), ...preview.legs.map((leg) => leg.to)],
    legs: preview.legs.map((leg) => ({ alternates: [], waypoints: leg.climbs })),
    key: preview.edition,
  };
}

export function CyclingRaceCard({
  onShow,
  onSaved,
  onSavedWeeks,
}: {
  readonly onShow: (route: DrawnRoute | undefined) => void;
  readonly onSaved: (tourId: string) => void;
  /** Saved one tour per race week: the grand tour that keeps them. */
  readonly onSavedWeeks: (grandTourId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [editions, setEditions] = useState<readonly CyclingEditionSummary[]>();
  const [editionId, setEditionId] = useState('');
  const [aircraftClass, setAircraftClass] = useState<AircraftClassId>(AircraftClassId.lightPiston);
  const [skippedStages, setSkippedStages] = useState<ReadonlySet<number>>(new Set());
  const [preview, setPreview] = useState<CyclingTourPreview>();
  const [name, setName] = useState('');
  const [byWeek, setByWeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.cyclingEditions().then(
      (answer) => {
        setEditions(answer);
        setEditionId((current) => current || (answer[0]?.id ?? ''));
      },
      (failure: unknown) => setError(errorText(failure, t)),
    );
  }, [t]);
  useEffect(() => () => onShow(undefined), [onShow]);

  const edition = editions?.find((entry) => entry.id === editionId);
  const stages = edition?.stages.map((stage) => stage.number) ?? [];
  const request = {
    edition: editionId,
    aircraftClass,
    ...(skippedStages.size === 0
      ? {}
      : { stages: stages.filter((number) => !skippedStages.has(number)) }),
  };

  // A changed choice is previewed again.
  useEffect(() => {
    if (editionId === '') return;
    let current = true;
    setBusy(true);
    setError(undefined);
    api
      .previewCyclingTour(request)
      .then(
        (answer) => {
          if (!current) return;
          setPreview(answer);
          onShow(previewRoute(answer));
        },
        (failure: unknown) => {
          if (!current) return;
          setPreview(undefined);
          onShow(undefined);
          setError(errorText(failure, t));
        },
      )
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
    // The request is made of these.
  }, [editionId, aircraftClass, skippedStages]);

  useEffect(() => {
    if (edition !== undefined) setName(`${edition.raceName} ${edition.year}`);
    setSkippedStages(new Set());
  }, [edition]);

  // Rest days cut the race into weeks; without them there is one part.
  const hasWeeks = (edition?.restDays.length ?? 0) > 0;
  const day = (value: string) =>
    new Date(`${value}T12:00:00Z`).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'short',
    });

  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const chosen = { ...request, name: name.trim() };
      if (byWeek && hasWeeks) onSavedWeeks(await api.createCyclingWeeks(chosen));
      else onSaved((await api.createCyclingTour(chosen)).id);
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  if (editions !== undefined && editions.length === 0) {
    return (
      <section className="card">
        <h2>{t(CommonKey.cyclingTitle)}</h2>
        <p className="muted">{t(CommonKey.cyclingNone)}</p>
      </section>
    );
  }
  const stageLegs = preview?.legs.filter((leg) => leg.stage !== null).length ?? 0;
  const transfers = (preview?.legs.length ?? 0) - stageLegs;
  return (
    <section className="card cycling-race">
      <h2>{t(CommonKey.cyclingTitle)}</h2>
      <p className="muted small">{t(CommonKey.cyclingIntro)}</p>
      <form
        className="stacked-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label>
          <span>{t(CommonKey.cyclingEdition)}</span>
          <select value={editionId} onChange={(event) => setEditionId(event.target.value)}>
            {editions?.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.raceName} {entry.year}
              </option>
            ))}
          </select>
        </label>
        {edition !== undefined && (
          <p className="muted small">
            {edition.sources.map((source) => (
              <span key={source.url}>
                {t(CommonKey.cyclingSource, { day: source.checkedOn })}{' '}
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>
                .{' '}
              </span>
            ))}
            {t(CommonKey.cyclingPlaces)}
          </p>
        )}
        <AircraftClassSelect value={aircraftClass} onChange={setAircraftClass} />
        {edition !== undefined && (
          <details>
            <summary>
              {t(CommonKey.cyclingStages, {
                count: edition.stages.length - skippedStages.size,
                total: edition.stages.length,
              })}
            </summary>
            <ul className="cycling-stages">
              {edition.stages.map((stage) => (
                <li key={stage.number}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!skippedStages.has(stage.number)}
                      onChange={(event) => {
                        const next = new Set(skippedStages);
                        if (event.target.checked) next.delete(stage.number);
                        else next.add(stage.number);
                        setSkippedStages(next);
                      }}
                    />{' '}
                    {t(CommonKey.cyclingStageLine, {
                      number: stage.number,
                      day: day(stage.date),
                      start: stage.start,
                      finish: stage.finish,
                    })}
                    {stage.climbs.length > 0 && (
                      <span className="muted small"> · {stage.climbs.join(', ')}</span>
                    )}
                  </label>
                </li>
              ))}
            </ul>
            {edition.restDays.length > 0 && (
              <p className="muted small">
                {t(CommonKey.cyclingRestDays, {
                  days: edition.restDays.map(day).join(', '),
                })}
              </p>
            )}
          </details>
        )}
        {preview !== undefined && (
          <>
            <p>
              {t(CommonKey.cyclingSummary, {
                count: stageLegs,
                transfers,
                nm: preview.legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
              })}
            </p>
            {preview.skipped.length > 0 && (
              <p className="warning small" role="note">
                {t(CommonKey.cyclingSkipped, {
                  stages: preview.skipped
                    .map((entry) => `${entry.stage} (${entry.town})`)
                    .join(', '),
                })}
              </p>
            )}
            {preview.highPasses.length > 0 && (
              <div className="warning small" role="note">
                <p>
                  {t(CommonKey.cyclingHighPasses, {
                    ceiling: preview.highPasses[0]?.ceilingFeet ?? 0,
                  })}
                </p>
                <ul>
                  {preview.highPasses.map((pass) => (
                    <li key={`${pass.stage}-${pass.name}`}>
                      {t(CommonKey.cyclingHighPass, {
                        stage: pass.stage,
                        name: pass.name,
                        elevation: pass.elevationFeet,
                        cross: pass.crossFeet,
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ol className="cycling-legs small">
              {preview.legs.map((leg, index) => (
                <li key={index} className={leg.stage === null ? 'muted' : undefined}>
                  {leg.stage === null
                    ? t(CommonKey.cyclingTransfer, { from: leg.from.ident, to: leg.to.ident })
                    : `${leg.title ?? ''}: ${leg.from.ident} → ${leg.to.ident}`}{' '}
                  ({leg.distanceNm} NM)
                </li>
              ))}
            </ol>
            <label>
              <span>{t(CommonKey.cyclingName)}</span>
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
            {hasWeeks && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={byWeek}
                  onChange={(event) => setByWeek(event.target.checked)}
                />
                <span>{t(CommonKey.cyclingByWeek)}</span>
              </label>
            )}
            <button type="submit" disabled={busy || preview.legs.length === 0}>
              {t(CommonKey.cyclingSave)}
            </button>
          </>
        )}
        {error !== undefined && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
