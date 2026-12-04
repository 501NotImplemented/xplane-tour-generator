/**
 * The route generator (M3, slice 1): a form for the request, the candidates
 * the server returns with their score parts, legs, alternates and warnings.
 * The chosen candidate is drawn on the map of the Airports card.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  CommonKey,
  GeneratorLimit,
  RouteTopology,
  type GeneratorResult,
  type RouteCandidate,
} from '@xtour/core';
import { api } from './api-client';
import {
  AircraftClassKeys,
  DefaultGeneratorForm,
  problemKey,
  routeText,
  toRequestBody,
  warningText,
  withAircraftClass,
  type GeneratorForm,
} from './generator-form';

/** Courses are written with three digits: 045°. */
const CourseDigits = 3;

export function GeneratorCard({
  selected,
  onSelect,
}: {
  selected: RouteCandidate | undefined;
  onSelect: (candidate: RouteCandidate | undefined) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<GeneratorForm>(DefaultGeneratorForm);
  const [result, setResult] = useState<GeneratorResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const update = (change: Partial<GeneratorForm>): void => setForm({ ...form, ...change });
  const pointToPoint = form.topology === RouteTopology.pointToPoint;

  const generate = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const departure = form.sameCountry
        ? await api.airport(form.departure.trim().toUpperCase())
        : undefined;
      const next = await api.generateRoutes(toRequestBody(form, departure?.isoCountry));
      setResult(next);
      onSelect(next.candidates[0]);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card generator">
      <h2>{t(CommonKey.generatorTitle)}</h2>
      <form
        className="generator-form"
        onSubmit={(event) => {
          event.preventDefault();
          void generate();
        }}
      >
        <label>
          {t(CommonKey.generatorTopology)}{' '}
          <select
            value={form.topology}
            onChange={(event) => update({ topology: event.target.value as RouteTopology })}
          >
            <option value={RouteTopology.radialLoop}>
              {t(CommonKey.generatorTopologyRadialLoop)}
            </option>
            <option value={RouteTopology.pointToPoint}>
              {t(CommonKey.generatorTopologyPointToPoint)}
            </option>
          </select>
        </label>
        <label>
          {t(CommonKey.generatorDeparture)}{' '}
          <input
            className="ident"
            value={form.departure}
            required
            onChange={(event) => update({ departure: event.target.value })}
          />
        </label>
        {pointToPoint && (
          <label>
            {t(CommonKey.generatorDestination)}{' '}
            <input
              className="ident"
              value={form.destination}
              required
              onChange={(event) => update({ destination: event.target.value })}
            />
          </label>
        )}
        <label>
          {t(CommonKey.generatorStops)}{' '}
          <input
            type="number"
            min={0}
            max={GeneratorLimit.maxStops}
            value={form.stops}
            onChange={(event) => update({ stops: Number(event.target.value) })}
          />
        </label>
        <label>
          {t(CommonKey.generatorAircraft)}{' '}
          <select
            value={form.aircraftClass}
            onChange={(event) =>
              setForm(withAircraftClass(form, event.target.value as AircraftClassId))
            }
          >
            {Object.values(AircraftClassId).map((id) => (
              <option key={id} value={id}>
                {t(AircraftClassKeys[id])}
              </option>
            ))}
          </select>
        </label>
        <label title={t(CommonKey.generatorSeedHint)}>
          {t(CommonKey.generatorSeed)}{' '}
          <input value={form.seed} onChange={(event) => update({ seed: event.target.value })} />
        </label>
        <label>
          <input
            type="checkbox"
            checked={form.avoidHubs}
            onChange={(event) => update({ avoidHubs: event.target.checked })}
          />{' '}
          {t(CommonKey.generatorAvoidHubs)}
        </label>
        <label>
          <input
            type="checkbox"
            checked={form.allowClosed}
            onChange={(event) => update({ allowClosed: event.target.checked })}
          />{' '}
          {t(CommonKey.generatorAllowClosed)}
        </label>
        <label>
          <input
            type="checkbox"
            checked={form.sameCountry}
            onChange={(event) => update({ sameCountry: event.target.checked })}
          />{' '}
          {t(CommonKey.generatorSameCountry)}
        </label>
        <button type="submit" disabled={busy}>
          {busy ? t(CommonKey.generatorGenerating) : t(CommonKey.generatorGenerate)}
        </button>
      </form>

      {error && <p className="error">{t(CommonKey.generatorFailed, { error })}</p>}
      {result?.problem && <p className="error">{t(problemKey(result.problem))}</p>}
      {result && (
        <p className="muted">
          {t(CommonKey.generatorSeedUsed, { seed: result.request.seed })}{' '}
          <button
            type="button"
            className="link"
            onClick={() => update({ seed: String(result.request.seed) })}
          >
            {t(CommonKey.generatorKeepSeed)}
          </button>
        </p>
      )}
      {result && result.candidates.length > 0 && (
        <ol className="candidates">
          {result.candidates.map((candidate, index) => (
            <Candidate
              key={index}
              candidate={candidate}
              selected={candidate === selected}
              onSelect={() => onSelect(candidate)}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function Candidate({
  candidate,
  selected,
  onSelect,
}: {
  candidate: RouteCandidate;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const { score } = candidate;
  return (
    <li className={selected ? 'selected' : undefined}>
      <button type="button" className="link" onClick={onSelect}>
        <code>{routeText(candidate)}</code>
      </button>
      <span className="muted">
        {' · '}
        {t(CommonKey.generatorSummary, {
          count: candidate.legs.length,
          distance: Math.round(candidate.totalNm),
        })}
        {' · '}
        {t(CommonKey.generatorScore, { score: Math.round(score.total) })}
      </span>
      {candidate.warnings.length > 0 && (
        <ul className="warnings">
          {candidate.warnings.map((warning, index) => (
            <li key={index} className="error">
              {warningText(warning, t)}
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <>
          <p className="muted">
            {t(CommonKey.generatorScoreParts, {
              legFit: Math.round(score.legFit),
              variety: Math.round(score.variety),
              scenery: Math.round(score.scenery),
              gaSuitability: Math.round(score.gaSuitability),
              alternates: Math.round(score.alternates),
              spread: Math.round(score.spread),
            })}
          </p>
          <ul className="legs">
            {candidate.legs.map((leg, index) => (
              <li key={index}>
                {t(CommonKey.generatorLeg, {
                  from: leg.from,
                  to: leg.to,
                  distance: Math.round(leg.distanceNm),
                  course: String(Math.round(leg.courseTrue)).padStart(CourseDigits, '0'),
                })}
                <span className="muted">
                  {' · '}
                  {leg.alternates.length > 0
                    ? t(CommonKey.generatorAlternates, {
                        list: leg.alternates.map((alternate) => alternate.ident).join(', '),
                      })
                    : t(CommonKey.generatorNoAlternates)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </li>
  );
}
