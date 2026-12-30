/**
 * The Hybrid Tour Builder (plan, section 4): pieces of candidates joined
 * into a route, built, checked and scored by the server, shown beside the
 * candidates it came from, and saved as a tour. The pieces come from the run
 * shown and from earlier runs of the session for the same aircraft class.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClasses,
  CommonKey,
  legSpokes,
  RouteTopology,
  TourLimit,
  type GeneratorResult,
  type HybridPreview,
  type HybridSection,
  type Tour,
} from '@xtour/core';
import { api } from './api-client';
import { errorText } from './error-text';
import { InstallFirst } from './InstallFirst';
import { defaultTourDescription, routeStops, warningLines } from './generator-form';
import {
  canAddSection,
  candidateChoice,
  fixedSection,
  hybridNoteText,
  hybridPayload,
  hybridRunOf,
  parseCandidateChoice,
  runKey,
  startingSections,
} from './hybrid-view';
import { LegTable } from './LegTable';
import { tourDescription } from './route-description';
import type { DrawnRoute } from './map/route-layers';

export function HybridBuilder({
  runs,
  onShow,
  onSaved,
}: {
  /** The run shown first, then earlier runs of the same aircraft class (`hybridRuns`). */
  runs: readonly GeneratorResult[];
  onShow: (route: DrawnRoute) => void;
  onSaved: (tour: Tour) => void;
}) {
  const { t } = useTranslation();
  const shown = runs[0];
  const request = shown?.request;
  const runCandidates = runs.map((run) => run.candidates);
  const [sections, setSections] = useState<HybridSection[]>(() =>
    startingSections(shown?.candidates ?? []),
  );
  const [hybrid, setHybrid] = useState<HybridPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [name, setName] = useState('');
  const [saveMessage, setSaveMessage] = useState<{ text: string; error: boolean }>();

  const change = (index: number, next: Partial<HybridSection>) => {
    setHybrid(undefined);
    setSaveMessage(undefined);
    setSections((current) =>
      current.map((section, at) =>
        at === index ? fixedSection({ ...section, ...next }, runCandidates) : section,
      ),
    );
  };

  if (shown === undefined || request === undefined) return null;
  const runName = (run: number): string => {
    const other = runs[run];
    return run === 0 || other === undefined
      ? t(CommonKey.generatorHybridThisRun)
      : t(CommonKey.generatorRunsItem, {
          route: (other.candidates[0]?.airports ?? []).map((airport) => airport.ident).join(' '),
          seed: other.request.seed,
        });
  };

  const compose = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    setSaveMessage(undefined);
    try {
      const payload = hybridPayload(sections, runs);
      const next = await api.composeHybrid(request, payload.sections, payload.otherRequests);
      setHybrid(next);
      setName(
        t(CommonKey.generatorHybridSaveName, {
          route: next.candidate.airports.map((airport) => airport.ident).join(' '),
        }).slice(0, TourLimit.maxNameLength),
      );
      onShow({
        airports: next.candidate.airports,
        legs: next.candidate.legs,
        ...(request.countries?.length ? { areas: request.countries } : {}),
      });
    } catch (failure) {
      setHybrid(undefined);
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const save = async (): Promise<void> => {
    if (hybrid === undefined) return;
    setBusy(true);
    try {
      const payload = hybridPayload(sections, runs);
      const tour = await api.saveHybridTour(
        name.trim(),
        request,
        payload.sections,
        payload.otherRequests,
        defaultTourDescription(hybrid.candidate),
      );
      setSaveMessage({ text: t(CommonKey.toursSaved, { name: tour.name }), error: false });
      onSaved(tour);
    } catch (failure) {
      setSaveMessage({ text: errorText(failure, t), error: true });
    } finally {
      setBusy(false);
    }
  };

  const candidate = hybrid?.candidate;
  return (
    <details className="hybrid-builder">
      <summary>{t(CommonKey.generatorHybridTitle)}</summary>
      <p className="muted small">{t(CommonKey.generatorHybridHint)}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void compose();
        }}
      >
        <ol className="hybrid-sections">
          {sections.map((section, index) => {
            const airports = runCandidates[section.run ?? 0]?.[section.rank - 1]?.airports ?? [];
            return (
              <li key={index}>
                <select
                  aria-label={t(CommonKey.generatorHybridCandidate, { rank: section.rank })}
                  value={candidateChoice(section)}
                  onChange={(event) => change(index, parseCandidateChoice(event.target.value))}
                >
                  {runs.length === 1
                    ? shown.candidates.map((_, at) => (
                        <option key={at} value={candidateChoice({ rank: at + 1 })}>
                          {t(CommonKey.generatorHybridCandidate, { rank: at + 1 })}
                        </option>
                      ))
                    : runs.map((run, runIndex) => (
                        <optgroup key={runKey(run)} label={runName(runIndex)}>
                          {run.candidates.map((_, at) => (
                            <option
                              key={at}
                              value={candidateChoice({ run: runIndex, rank: at + 1 })}
                            >
                              {t(CommonKey.generatorHybridCandidate, { rank: at + 1 })}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                </select>{' '}
                <label>
                  {t(CommonKey.generatorHybridFrom)}{' '}
                  <select
                    value={section.from}
                    onChange={(event) => change(index, { from: Number(event.target.value) })}
                  >
                    {airports.slice(0, -1).map((airport, at) => (
                      <option key={at} value={at}>
                        {airport.ident}
                      </option>
                    ))}
                  </select>
                </label>{' '}
                <label>
                  {t(CommonKey.generatorHybridTo)}{' '}
                  <select
                    value={section.to}
                    onChange={(event) => change(index, { to: Number(event.target.value) })}
                  >
                    {airports.map((airport, at) =>
                      at > section.from ? (
                        <option key={at} value={at}>
                          {airport.ident}
                        </option>
                      ) : null,
                    )}
                  </select>
                </label>{' '}
                {sections.length > 1 && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setHybrid(undefined);
                      setSections((current) => current.filter((_, at) => at !== index));
                    }}
                  >
                    {t(CommonKey.generatorHybridRemove)}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <p>
          <button
            type="button"
            disabled={!canAddSection(sections)}
            onClick={() => {
              setHybrid(undefined);
              setSections((current) => {
                const last = current.at(-1);
                const run = last?.run ?? 0;
                const count = runCandidates[run]?.length ?? 1;
                const rank = last === undefined ? 1 : (last.rank % count) + 1;
                return [
                  ...current,
                  fixedSection({ run, rank, from: last?.to ?? 0, to: 0 }, runCandidates),
                ];
              });
            }}
          >
            {t(CommonKey.generatorHybridAdd)}
          </button>{' '}
          <button type="submit" className="primary" disabled={busy}>
            {busy && hybrid === undefined
              ? t(CommonKey.generatorHybridComposing)
              : t(CommonKey.generatorHybridCompose)}
          </button>
        </p>
      </form>
      {error && <p className="error">{error}</p>}
      {hybrid && candidate && (
        <div className="hybrid-result">
          <p>
            {routeStops(candidate).map((stop, index) => (
              <span key={index} className="route-stop">
                {index > 0 && ' → '}
                <code>{stop.ident}</code>
              </span>
            ))}
          </p>
          <InstallFirst idents={candidate.airports.map((airport) => airport.ident)} />
          <p>
            <strong>
              {t(CommonKey.generatorHybridResult, {
                summary: t(CommonKey.generatorSummary, {
                  count: candidate.legs.length,
                  distance: Math.round(candidate.totalNm),
                }),
                score: Math.round(candidate.score.total),
              })}
            </strong>
          </p>
          <ul className="muted">
            {hybrid.sources.map((source) => {
              const figures = {
                rank: source.rank,
                score: Math.round(source.total),
                distance: Math.round(source.totalNm),
              };
              return (
                <li key={`${source.run}:${source.rank}`}>
                  {source.run === 0
                    ? t(CommonKey.generatorHybridSource, figures)
                    : t(CommonKey.generatorHybridSourceOther, {
                        ...figures,
                        run: runName(hybridRunOf(source.run, sections)),
                      })}
                </li>
              );
            })}
          </ul>
          {(hybrid.notes.length > 0 || candidate.warnings.length > 0) && (
            <ul className="warnings">
              {hybrid.notes.map((note, index) => (
                <li key={`note-${index}`} className="muted">
                  {hybridNoteText(note, t)}
                </li>
              ))}
              {warningLines(candidate.warnings, t).map((line) => (
                <li key={line.key} className={line.problem ? 'error' : 'warning-note'}>
                  {line.text}
                </li>
              ))}
            </ul>
          )}
          <p>{tourDescription(candidate, request.topology, t)}</p>
          <p className="muted">
            {t(CommonKey.generatorScoreParts, {
              legFit: Math.round(candidate.score.legFit),
              variety: Math.round(candidate.score.variety),
              scenery: Math.round(candidate.score.scenery),
              gaSuitability: Math.round(candidate.score.gaSuitability),
              alternates: Math.round(candidate.score.alternates),
              spread: Math.round(candidate.score.spread),
              daylight: Math.round(candidate.score.daylight),
            })}
          </p>
          <LegTable
            legs={candidate.legs}
            airports={candidate.airports}
            visualRules={AircraftClasses[request.aircraftClass].visualRules}
            {...(request.topology === RouteTopology.hubAndSpoke
              ? { spokes: legSpokes(candidate.airports.map((airport) => airport.ident)) }
              : {})}
          />
          <form
            className="save-tour"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label>
              {t(CommonKey.toursSaveName)}{' '}
              <input
                value={name}
                maxLength={TourLimit.maxNameLength}
                onChange={(event) => setName(event.target.value)}
              />
            </label>{' '}
            <button type="submit" disabled={busy || name.trim() === ''}>
              {t(CommonKey.toursSaveAs)}
            </button>
            {saveMessage && (
              <span className={saveMessage.error ? 'error' : 'muted'}> {saveMessage.text}</span>
            )}
          </form>
        </div>
      )}
    </details>
  );
}
