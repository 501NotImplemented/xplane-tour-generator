/**
 * Cycling grand tour routes (plan, section 22): pick a race edition and
 * an aircraft class; each stage becomes a leg between the airports
 * nearest its start and finish towns, with the stage's climbs to fly
 * over. A one-day race is one flight over its course, or a tour landing
 * along it. Each race with its source.
 */
import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AircraftClassId, CommonKey, RaceFormat } from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import { api, type CyclingEditionSummary, type CyclingTourPreview } from './api-client';
import { errorText } from './error-text';
import { HintTip, LabelText } from './HintTip';
import type { DrawnRoute } from './map/route-layers';

/** The kinds of race, in the order they are listed. */
const RaceGroups = [
  { format: RaceFormat.grandTour, title: CommonKey.cyclingGrandTours },
  { format: RaceFormat.stageRace, title: CommonKey.cyclingStageRaces },
  { format: RaceFormat.oneDay, title: CommonKey.cyclingOneDayRaces },
] as const;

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
  const [landings, setLandings] = useState(false);
  const [preview, setPreview] = useState<CyclingTourPreview>();
  const [name, setName] = useState('');
  const [byWeek, setByWeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.cyclingEditions().then(
      (answer) => setEditions(answer),
      (failure: unknown) => setError(errorText(failure, t)),
    );
  }, [t]);
  useEffect(() => () => onShow(undefined), [onShow]);

  const edition = editions?.find((entry) => entry.id === editionId);
  const oneDay = edition?.format === RaceFormat.oneDay;
  const stages = edition?.stages.map((stage) => stage.number) ?? [];
  const request = {
    edition: editionId,
    aircraftClass,
    ...(skippedStages.size === 0
      ? {}
      : { stages: stages.filter((number) => !skippedStages.has(number)) }),
    ...(oneDay && landings ? { landings } : {}),
  };

  // A changed choice is previewed again.
  useEffect(() => {
    if (editionId === '') {
      setPreview(undefined);
      onShow(undefined);
      return;
    }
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
  }, [editionId, aircraftClass, skippedStages, landings]);

  useEffect(() => {
    if (edition !== undefined) setName(`${edition.raceName} ${edition.year}`);
    setSkippedStages(new Set());
    setLandings(false);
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
  const legsOf = stageLegsOf(preview);
  const leftOut = new Map(preview?.skipped.map((entry) => [entry.stage, entry.town]));
  const chosen = (edition?.stages.length ?? 0) - skippedStages.size;
  const toggle = (number: number, on: boolean) => {
    const next = new Set(skippedStages);
    if (on) next.delete(number);
    else next.add(number);
    setSkippedStages(next);
  };
  return (
    <section className="card cycling-race">
      <h2>
        <LabelText text={t(CommonKey.cyclingTitle)} hint={t(CommonKey.cyclingIntro)} />
      </h2>
      {RaceGroups.map(({ format, title }) => {
        const races = editions?.filter((entry) => entry.format === format) ?? [];
        return races.length === 0 ? null : (
          <details
            key={format}
            className="cycling-group"
            open={format === RaceFormat.grandTour ? true : undefined}
          >
            <summary>
              {t(title)} <span className="muted small">{races.length}</span>
            </summary>
            {raceList(races)}
          </details>
        );
      })}
      {editionId === '' && error !== undefined && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );

  function raceLine(entry: CyclingEditionSummary): string {
    const first = entry.stages[0];
    if (entry.format === RaceFormat.oneDay && first !== undefined) {
      const loop = first.start === first.finish;
      return t(loop ? CommonKey.cyclingOneDayLoop : CommonKey.cyclingOneDayLine, {
        day: day(first.date),
        start: first.start,
        finish: first.finish,
        km: first.km ?? 0,
      });
    }
    const last = entry.stages.at(-1);
    return t(CommonKey.cyclingRaceLine, {
      count: entry.stages.length,
      from: first === undefined ? '' : day(first.date),
      to: last === undefined ? '' : day(last.date),
    });
  }

  function raceList(races: readonly CyclingEditionSummary[]) {
    return (
      <ul className="cycling-races">
        {races.map((entry) => {
          const open = entry.id === editionId;
          return (
            <li key={entry.id} className={open ? 'cycling-race-item open' : 'cycling-race-item'}>
              <div className="cycling-race-head">
                <div>
                  <strong>
                    {entry.raceName} {entry.year}
                  </strong>
                  <div className="muted small">{raceLine(entry)}</div>
                </div>
                <button
                  type="button"
                  className={open ? 'secondary' : 'primary'}
                  aria-expanded={open}
                  onClick={() => setEditionId(open ? '' : entry.id)}
                >
                  {t(open ? CommonKey.cyclingClose : CommonKey.cyclingOpen)}
                </button>
              </div>
              {open && raceForm(entry)}
            </li>
          );
        })}
      </ul>
    );
  }

  function raceForm(edition: CyclingEditionSummary) {
    return (
      <form
        className="cycling-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <small className="cycling-source">
          {edition.sources.map((source) => (
            <span key={source.url}>
              {t(CommonKey.cyclingSource, { day: source.checkedOn })}{' '}
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.name}
              </a>{' '}
            </span>
          ))}
          <HintTip>{t(CommonKey.cyclingPlaces)}</HintTip>
        </small>
        <AircraftClassSelect value={aircraftClass} onChange={setAircraftClass} />
        {preview !== undefined && (
          <p className="cycling-summary" aria-live="polite">
            {t(oneDay ? CommonKey.cyclingOneDaySummary : CommonKey.cyclingSummary, {
              count: stageLegs,
              transfers,
              nm: preview.legs.reduce((sum, leg) => sum + leg.distanceNm, 0),
            })}
          </p>
        )}
        {preview !== undefined && preview.highPasses.length > 0 && (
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
        {oneDay ? courseOf(edition) : stagesOf(edition)}
        {preview !== undefined && (
          <div className="cycling-save">
            <label>
              <span>{t(CommonKey.cyclingName)}</span>
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
            {hasWeeks && (
              <label className="cycling-week">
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
          </div>
        )}
        {error !== undefined && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    );
  }

  /** A one-day race: one flight or landings on the way, its legs and points. */
  function courseOf(edition: CyclingEditionSummary) {
    const stage = edition.stages[0];
    if (stage === undefined) return null;
    const points = stage.climbs;
    return (
      <div className="cycling-stages" aria-busy={busy}>
        {points.length > 0 && (
          <label className="cycling-week">
            <input
              type="checkbox"
              checked={landings}
              onChange={(event) => setLandings(event.target.checked)}
            />
            <span>{t(CommonKey.cyclingLandings)}</span>
          </label>
        )}
        {landings && !busy && preview?.legs.length === 1 && (
          <p className="muted small">{t(CommonKey.cyclingNoLandings)}</p>
        )}
        <ol>
          {preview?.legs.map((leg, index) => (
            <li key={index} className="cycling-stage-leg">
              {leg.from.ident} → {leg.to.ident} · {leg.distanceNm} NM
            </li>
          ))}
          {leftOut.has(stage.number) && (
            <li className="cycling-stage-left">
              ⚠ {t(CommonKey.cyclingSkipped, { stages: leftOut.get(stage.number) ?? '' })}
            </li>
          )}
        </ol>
        {points.length > 0 && (
          <p className="cycling-stage-climbs">
            {t(CommonKey.cyclingPoints, { points: points.join(', ') })}
          </p>
        )}
        <p className="muted small">{t(CommonKey.cyclingApproximate)}</p>
      </div>
    );
  }

  function stagesOf(edition: CyclingEditionSummary) {
    return (
      <fieldset className="cycling-stages" aria-busy={busy}>
        <legend>
          <label className="cycling-all">
            <input
              type="checkbox"
              checked={skippedStages.size === 0}
              ref={(box) => {
                if (box !== null) box.indeterminate = skippedStages.size > 0 && chosen > 0;
              }}
              onChange={(event) =>
                setSkippedStages(
                  event.target.checked
                    ? new Set()
                    : new Set(edition.stages.map((stage) => stage.number)),
                )
              }
            />
            {t(CommonKey.cyclingStages, { count: chosen, total: edition.stages.length })}
          </label>
        </legend>
        <ol>
          {edition.stages.map((stage, index) => {
            const on = !skippedStages.has(stage.number);
            const legs = legsOf.get(stage.number);
            const rest = edition.restDays.filter(
              (restDay) =>
                restDay < stage.date &&
                (index === 0 || restDay > (edition.stages[index - 1]?.date ?? '')),
            );
            return (
              <Fragment key={stage.number}>
                {rest.map((restDay) => (
                  <li key={restDay} className="cycling-rest">
                    {t(CommonKey.cyclingRestDay, { day: day(restDay) })}
                  </li>
                ))}
                {on &&
                  legs?.transfers.map((leg, at) => (
                    <li key={`t${at}`} className="cycling-transfer">
                      {t(CommonKey.cyclingTransfer, { from: leg.from.ident, to: leg.to.ident })} ·{' '}
                      {leg.distanceNm} NM
                    </li>
                  ))}
                <li className={on ? 'cycling-stage' : 'cycling-stage off'}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={(event) => toggle(stage.number, event.target.checked)}
                    />
                    <span className="cycling-stage-text">
                      <span className="cycling-stage-title">
                        {t(CommonKey.cyclingStageLine, {
                          number: stage.number,
                          day: day(stage.date),
                          start: stage.start,
                          finish: stage.finish,
                        })}
                      </span>
                      {on && legs?.stage !== undefined && (
                        <span className="cycling-stage-leg">
                          {legs.stage.from.ident} → {legs.stage.to.ident} · {legs.stage.distanceNm}{' '}
                          NM
                        </span>
                      )}
                      {on && leftOut.has(stage.number) && (
                        <span className="cycling-stage-left">
                          ⚠{' '}
                          {t(CommonKey.cyclingSkipped, {
                            stages: `${stage.number} (${leftOut.get(stage.number) ?? ''})`,
                          })}
                        </span>
                      )}
                      {stage.climbs.length > 0 && (
                        <span className="cycling-stage-climbs">⛰ {stage.climbs.join(', ')}</span>
                      )}
                    </span>
                  </label>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </fieldset>
    );
  }
}

type PreviewLeg = CyclingTourPreview['legs'][number];

/** Each stage's leg and the positioning legs flown before it. */
function stageLegsOf(
  preview: CyclingTourPreview | undefined,
): ReadonlyMap<number, { stage?: PreviewLeg; transfers: readonly PreviewLeg[] }> {
  const byStage = new Map<number, { stage?: PreviewLeg; transfers: PreviewLeg[] }>();
  let waiting: PreviewLeg[] = [];
  for (const leg of preview?.legs ?? []) {
    if (leg.stage === null) {
      waiting.push(leg);
      continue;
    }
    const entry = byStage.get(leg.stage) ?? { transfers: [] };
    entry.stage ??= leg;
    entry.transfers.push(...waiting);
    waiting = [];
    byStage.set(leg.stage, entry);
  }
  return byStage;
}
