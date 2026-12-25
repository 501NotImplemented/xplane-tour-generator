/**
 * The route generator (M3): a form for the request, a choice of the test
 * tours, and the candidates the server returns: a short description, score
 * parts, legs with times, magnetic courses and alternates, and warnings.
 * The chosen candidate is drawn on the map. Choosing a test tour generates
 * it at once and scrolls to its routes.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WarningList } from './WarningList';
import { InstallFirst } from './InstallFirst';
import { FolderScenerySelect } from './FolderScenerySelect';
import {
  AircraftClasses,
  CommonKey,
  GeneratorLimit,
  legSpokes,
  RouteTopology,
  TestPresets,
  TourLimit,
  type GeneratorRequest,
  type GeneratorResult,
  type PilotHistory,
  type Tour,
  type RouteCandidate,
  type CandidateWeather,
  type FieldFood,
  type TestPresetId,
} from '@xtour/core';
import { MyAircraftPicker } from './MyAircraftPicker';
import { saveMyAircraft } from './my-aircraft';
import { AirportPicker } from './AirportPicker';
import { EventPicker } from './EventPicker';
import { FlyInGroup } from './FlyInGroup';
import { api } from './api-client';
import {
  PersonalFeatures,
  personalText,
  setUkrainianAirfields,
  ukrainianAirfields,
  ukrainianAirfieldsText,
  type UkrainianAirfields,
} from './personal';
import { errorText } from './error-text';
import { LabelText } from './HintTip';
import { resolveWaypoints } from './resolve-waypoints';
import { formErrorText } from './rule-form';
import {
  DefaultGeneratorForm,
  mustPassOf,
  withPickedPoint,
  PresetKeys,
  fromPreset,
  lastLandingText,
  problemKey,
  routeStops,
  toRequestBody,
  toSurpriseBody,
  withRequest,
  withAircraftClass,
  withCatalogEvent,
  type GeneratorForm,
  candidateKey,
  defaultTourDescription,
  defaultTourName,
  customsHint,
} from './generator-form';
import { HybridBuilder } from './HybridBuilder';
import { hybridCandidateCount, hybridRuns, runKey, withRun } from './hybrid-view';
import { LegTable } from './LegTable';
import { formatUtc, tourDescription } from './route-description';
import type { DrawnRoute } from './map/route-layers';
import { WeatherCheckBar, WeatherLegs, WeatherSummary, useWeatherCheck } from './CandidateWeather';
import { AirspaceCheckBar, AirspaceSummary, useAirspaceCheck } from './CandidateAirspaces';
import type { CandidateAirspaces } from './airspace-check';
import { FieldFoodBar, FieldFoodLine, turnField, useFieldFood } from './FieldFood';

/** "2027-01-15T18:30:00.000Z" → "2027-01-15T18:30" (the datetime-local format). */
const MinutePrecision = 'YYYY-MM-DDTHH:mm'.length;
const ReducedMotion = '(prefers-reduced-motion: reduce)';

/** A candidate on the map, with the countries the request kept it to outlined. */
export function shownCandidate(
  candidate: RouteCandidate | undefined,
  request: Pick<GeneratorRequest, 'countries'>,
): DrawnRoute | undefined {
  return candidate === undefined ? undefined : { ...candidate, areas: request.countries ?? [] };
}

export function GeneratorCard({
  onSelect,
  onSaved,
  departure,
  picking,
  onPicking,
  picked,
  blocked = false,
}: {
  /**
   * An airport picked on the map to depart from; each new request fills the
   * field, and with `hamburger` runs a $100 hamburger from it at once.
   */
  departure?: { readonly ident: string; readonly hamburger?: boolean } | undefined;
  onSelect: (route: DrawnRoute | undefined) => void;
  onSaved: (tour: Tour) => void;
  /** A click on the map picks a place to fly over while this is on. */
  picking?: boolean;
  onPicking?: (on: boolean) => void;
  /** The place last picked on the map: each new one is added to the field. */
  picked?: { readonly latitude: number; readonly longitude: number } | undefined;
  /** No airports to plan with yet (the line above Planning says why): nothing can run. */
  blocked?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState<GeneratorForm>(DefaultGeneratorForm);
  const [preset, setPreset] = useState<TestPresetId | ''>('');
  const [result, setResult] = useState<GeneratorResult>();
  // Runs of this session, newest first, to go back to (candidate history).
  const [runs, setRuns] = useState<GeneratorResult[]>([]);
  // Kept here, not taken from the map: the map also shows opened tours.
  const [chosen, setChosen] = useState(0);
  const [busy, setBusy] = useState(false);
  // A string: the generator failed; a form mistake is shown as it is.
  const [error, setError] = useState<string | { readonly form: string }>();
  const weatherCheck = useWeatherCheck(result);
  const airspaceCheck = useAirspaceCheck(result);
  const foodCheck = useFieldFood(result);
  const update = (change: Partial<GeneratorForm>): void => setForm({ ...form, ...change });

  useEffect(() => {
    if (departure === undefined) return;
    setForm((current) => ({ ...current, departure: departure.ident }));
    if (departure.hamburger === true) void hamburger(departure.ident);
    // Only a new pick runs it; the form's other fields are read as they are.
  }, [departure]);
  useEffect(() => {
    if (picked !== undefined) setForm((current) => withPickedPoint(current, picked));
  }, [picked]);
  const pointToPoint = form.topology === RouteTopology.pointToPoint;
  const hub = form.topology === RouteTopology.hubAndSpoke;

  const results = useRef<HTMLDivElement>(null);
  // Where the pilot last landed and where they have been (logbook, recorder).
  const [history, setHistory] = useState<PilotHistory>();
  useEffect(() => {
    api.pilotHistory().then(setHistory, () => setHistory(undefined));
  }, []);
  const lastLanding = history?.lastLanding ?? null;
  // The Ukrainian airfields repository, a preferred source of the Ukraine preset.
  const [uaSource, setUaSource] = useState<UkrainianAirfields>();
  const [uaFolder, setUaFolder] = useState('');
  useEffect(() => {
    if (!PersonalFeatures) return;
    ukrainianAirfields().then(
      (source) => {
        setUaSource(source);
        setUaFolder(source.repository ?? '');
      },
      () => setUaSource(undefined),
    );
  }, []);
  const saveUaFolder = async (): Promise<void> => {
    try {
      const source = await setUkrainianAirfields(uaFolder);
      setUaSource(source);
    } catch (failure) {
      setError(errorText(failure, t));
    }
  };

  const generate = async (request: GeneratorForm = form): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const departure = request.sameCountry
        ? await api.airport(request.departure.trim().toUpperCase())
        : undefined;
      // Fresh, so a flight just landed counts as visited.
      const visited = request.avoidVisited ? (await api.pilotHistory()).visited : [];
      const preferred =
        PersonalFeatures && request.preferPersonal
          ? (await ukrainianAirfields()).airfields.map((airfield) => airfield.ident)
          : [];
      const places = await resolveWaypoints(request.mustPass);
      if ('error' in places) {
        setError({ form: formErrorText(places.error, t) });
        return;
      }
      const next = await api.generateRoutes(
        toRequestBody(
          request,
          departure?.isoCountry,
          visited,
          preferred,
          mustPassOf(places.waypoints),
        ),
      );
      setResult(next);
      setRuns((current) => withRun(current, next));
      setChosen(0);
      onSelect(shownCandidate(next.candidates[0], next.request));
      // The routes come below the form: bring the best one into view.
      requestAnimationFrame(() =>
        results.current?.scrollIntoView({
          behavior: window.matchMedia(ReducedMotion).matches ? 'auto' : 'smooth',
          block: 'start',
        }),
      );
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  /** Surprise Me: the server draws the shape, base, stops and destination. */
  const surprise = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const departure =
        form.sameCountry && form.departure.trim() !== ''
          ? await api.airport(form.departure.trim().toUpperCase())
          : undefined;
      const visited = form.avoidVisited ? (await api.pilotHistory()).visited : [];
      const preferred =
        PersonalFeatures && form.preferPersonal
          ? (await ukrainianAirfields()).airfields.map((airfield) => airfield.ident)
          : [];
      const next = await api.surprise(
        toSurpriseBody(form, departure?.isoCountry, visited, preferred),
      );
      setForm(withRequest(form, next.request));
      setPreset('');
      setResult(next);
      setRuns((current) => withRun(current, next));
      setChosen(0);
      onSelect(shownCandidate(next.candidates[0], next.request));
      requestAnimationFrame(() =>
        results.current?.scrollIntoView({
          behavior: window.matchMedia(ReducedMotion).matches ? 'auto' : 'smooth',
          block: 'start',
        }),
      );
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  /** The $100 hamburger: from the departure out to a nearby field and back. */
  async function hamburger(ident: string = form.departure): Promise<void> {
    const home = ident.trim().toUpperCase();
    if (home === '') {
      setError({ form: t(CommonKey.generatorHamburgerNoDeparture) });
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const visited = form.avoidVisited ? (await api.pilotHistory()).visited : [];
      const preferred =
        PersonalFeatures && form.preferPersonal
          ? (await ukrainianAirfields()).airfields.map((airfield) => airfield.ident)
          : [];
      const { aircraftClass, allowClosed, allowMilitary, avoided, plannedAt, ...rest } =
        toSurpriseBody({ ...form, departure: home }, undefined, visited, preferred);
      const next = await api.hamburger({
        departure: home,
        aircraftClass,
        allowClosed,
        allowMilitary,
        folderScenery: rest.folderScenery,
        ...(avoided === undefined ? {} : { avoided }),
        ...(rest.preferred === undefined ? {} : { preferred: rest.preferred }),
        ...(plannedAt === undefined ? {} : { plannedAt }),
      });
      setForm((current) => withRequest(current, next.request));
      setPreset('');
      setResult(next);
      setRuns((current) => withRun(current, next));
      setChosen(0);
      onSelect(shownCandidate(next.candidates[0], next.request));
      requestAnimationFrame(() =>
        results.current?.scrollIntoView({
          behavior: window.matchMedia(ReducedMotion).matches ? 'auto' : 'smooth',
          block: 'start',
        }),
      );
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  }

  const choosePreset = (id: TestPresetId | ''): void => {
    setPreset(id);
    const chosen = TestPresets.find((item) => item.id === id);
    if (chosen === undefined) return;
    // Fills the form only: the pilot looks it over and presses Generate.
    const filled = fromPreset(chosen);
    setForm(filled);
    // The example's aircraft becomes the pilot's, so the field shows it.
    saveMyAircraft({ profileId: null, aircraftClass: filled.aircraftClass });
  };

  const checkbox = (
    key:
      | 'avoidHubs'
      | 'allowClosed'
      | 'allowMilitary'
      | 'sameCountry'
      | 'avoidVisited'
      | 'preferPersonal'
      | 'preferSights',
    label: CommonKey | { readonly text: string },
    hint?: CommonKey,
  ) => (
    <label>
      <input
        type="checkbox"
        checked={form[key]}
        onChange={(event) => update({ [key]: event.target.checked })}
      />
      <LabelText
        text={typeof label === 'string' ? t(label) : label.text}
        hint={hint === undefined ? undefined : t(hint)}
      />
    </label>
  );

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
            <option value={RouteTopology.hubAndSpoke}>{t(CommonKey.generatorTopologyHub)}</option>
          </select>
        </label>
        <label>
          {t(CommonKey.generatorDeparture)}{' '}
          <AirportPicker
            value={form.departure}
            required
            onChange={(departure) => update({ departure })}
          />
        </label>
        {lastLanding !== null && (
          <button
            type="button"
            className="link"
            title={lastLandingText(lastLanding, t)}
            onClick={() => update({ departure: lastLanding.ident })}
          >
            {t(CommonKey.generatorContinueFrom, { ident: lastLanding.ident })}
          </button>
        )}
        {pointToPoint && (
          <label>
            {t(CommonKey.generatorDestination)}{' '}
            <AirportPicker
              value={form.destination}
              required
              onChange={(destination) => update({ destination })}
            />
          </label>
        )}
        {pointToPoint && (
          <details className="generator-event" open={form.eventName !== ''}>
            <summary title={t(CommonKey.generatorEventHint)}>{t(CommonKey.generatorEvent)}</summary>
            <p className="muted small">{t(CommonKey.generatorEventHint)}</p>
            <EventPicker form={form} onPick={(event) => setForm(withCatalogEvent(form, event))} />
            <label>
              {t(CommonKey.generatorEventName)}{' '}
              <input
                value={form.eventName}
                maxLength={TourLimit.maxNameLength}
                onChange={(event) => update({ eventName: event.target.value })}
              />
            </label>{' '}
            <label>
              {t(CommonKey.generatorEventStart)}{' '}
              <input
                type="date"
                required={form.eventName.trim() !== ''}
                value={form.eventStart}
                onChange={(event) => update({ eventStart: event.target.value })}
              />
            </label>{' '}
            <label>
              {t(CommonKey.generatorEventEnd)}{' '}
              <input
                type="date"
                required={form.eventName.trim() !== ''}
                min={form.eventStart}
                value={form.eventEnd}
                onChange={(event) => update({ eventEnd: event.target.value })}
              />
            </label>{' '}
            <label>
              {t(CommonKey.generatorEventUrl)}{' '}
              <input
                type="url"
                placeholder="https://"
                value={form.eventUrl}
                onChange={(event) => update({ eventUrl: event.target.value })}
              />
            </label>
            <label>
              {t(CommonKey.generatorEventArrival)}{' '}
              <input
                type="url"
                placeholder="https://"
                value={form.eventArrivalUrl}
                onChange={(event) => update({ eventArrivalUrl: event.target.value })}
              />
            </label>
            <label title={t(CommonKey.generatorEventAlternatesHint)}>
              {t(CommonKey.generatorEventAlternates)}{' '}
              <input
                value={form.eventAlternates}
                placeholder="KFLD KATW"
                onChange={(event) => update({ eventAlternates: event.target.value })}
              />
            </label>
            <FlyInGroup form={form} />
          </details>
        )}
        <label>
          {t(hub ? CommonKey.generatorSpokes : CommonKey.generatorStops)}{' '}
          <input
            type="number"
            min={hub ? 1 : 0}
            max={hub ? GeneratorLimit.maxSpokes : GeneratorLimit.maxStops}
            value={form.stops}
            onChange={(event) => update({ stops: Number(event.target.value) })}
          />
        </label>
        {hub && (
          <label>
            <LabelText
              text={t(CommonKey.generatorSpokeStops)}
              hint={t(CommonKey.generatorSpokeStopsHint)}
            />
            <input
              type="number"
              min={1}
              max={GeneratorLimit.maxSpokeStops}
              value={form.spokeStops}
              onChange={(event) => update({ spokeStops: Number(event.target.value) })}
            />
          </label>
        )}
        <MyAircraftPicker
          onResolved={(resolved) =>
            setForm((current) =>
              current.aircraftClass === resolved.aircraftClass
                ? current
                : withAircraftClass(current, resolved.aircraftClass),
            )
          }
        />
        <details className="generator-more">
          <summary>{t(CommonKey.generatorMore)}</summary>
          <label>
            <LabelText
              text={t(CommonKey.generatorPlannedAt)}
              hint={t(CommonKey.generatorPlannedAtHint)}
            />
            <input
              type="datetime-local"
              value={form.plannedAt}
              onChange={(event) => update({ plannedAt: event.target.value })}
            />
          </label>
          <label>
            {t(CommonKey.generatorPreset)}{' '}
            <select
              value={preset}
              onChange={(event) => choosePreset(event.target.value as TestPresetId | '')}
            >
              <option value="">{t(CommonKey.generatorPresetNone)}</option>
              {TestPresets.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(PresetKeys[item.id])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t(CommonKey.generatorMaxTotal)}{' '}
            <input
              className="distance"
              type="number"
              min={1}
              value={form.maxTotalNm}
              onChange={(event) => update({ maxTotalNm: event.target.value })}
            />
          </label>
          {!pointToPoint && (
            <label>
              {t(CommonKey.generatorMaxRadius)}{' '}
              <input
                className="distance"
                type="number"
                min={1}
                value={form.maxRadiusNm}
                onChange={(event) => update({ maxRadiusNm: event.target.value })}
              />
            </label>
          )}
          <label className="seed-field">
            <LabelText text={t(CommonKey.generatorSeed)} hint={t(CommonKey.generatorSeedHint)} />
            <input value={form.seed} onChange={(event) => update({ seed: event.target.value })} />
          </label>
          {checkbox('avoidHubs', CommonKey.generatorAvoidHubs)}
          {checkbox('allowClosed', CommonKey.generatorAllowClosed)}
          {checkbox('allowMilitary', CommonKey.generatorAllowMilitary)}
          {checkbox('sameCountry', CommonKey.generatorSameCountry)}
          {/* Staying in one country crosses no border: customs do not apply, so the
              box is off and cannot be changed; the pilot's choice comes back with
              the country. */}
          <label className={form.sameCountry ? 'disabled' : undefined}>
            <input
              type="checkbox"
              checked={form.clearCustoms && !form.sameCountry}
              disabled={form.sameCountry}
              onChange={(event) => update({ clearCustoms: event.target.checked })}
            />
            <LabelText
              text={t(CommonKey.generatorClearCustoms)}
              hint={customsHint(t, i18n.language)}
            />
          </label>
          {checkbox(
            'preferSights',
            CommonKey.generatorPreferSights,
            CommonKey.generatorPreferSightsHint,
          )}
          <FolderScenerySelect
            value={form.folderScenery}
            onChange={(folderScenery) => update({ folderScenery })}
          />
          <label>
            <LabelText
              text={t(CommonKey.generatorMustPass)}
              hint={t(CommonKey.generatorMustPassHint)}
            />
            <textarea
              rows={2}
              value={form.mustPass}
              onChange={(event) => update({ mustPass: event.target.value })}
            />
          </label>
          {onPicking !== undefined && (
            <p>
              <button
                type="button"
                className="secondary"
                aria-pressed={picking === true}
                onClick={() => onPicking(picking !== true)}
              >
                {t(picking === true ? CommonKey.generatorPickDone : CommonKey.generatorPickOnMap)}
              </button>
            </p>
          )}
          {checkbox(
            'avoidVisited',
            CommonKey.generatorAvoidVisited,
            CommonKey.generatorAvoidVisitedHint,
          )}
          {PersonalFeatures &&
            checkbox('preferPersonal', { text: personalText('preferUa', i18n.language) })}
          {PersonalFeatures && form.preferPersonal && uaSource !== undefined && (
            <div className="ua-source">
              <p className={uaSource.problem === null ? 'muted' : 'warning-text'}>
                {ukrainianAirfieldsText(uaSource, i18n.language)}
              </p>
              {(uaSource.repository === null || uaSource.problem !== null) && (
                <span className="ua-folder">
                  <input
                    aria-label={personalText('uaFolder', i18n.language)}
                    placeholder={personalText('uaFolder', i18n.language)}
                    value={uaFolder}
                    onChange={(event) => setUaFolder(event.target.value)}
                  />{' '}
                  <button type="button" onClick={() => void saveUaFolder()}>
                    {personalText('uaSave', i18n.language)}
                  </button>
                </span>
              )}
            </div>
          )}
        </details>
        <button type="submit" className="primary" disabled={busy || blocked}>
          {busy ? t(CommonKey.generatorGenerating) : t(CommonKey.generatorGenerate)}
        </button>{' '}
        <button
          type="button"
          disabled={busy || blocked}
          title={t(CommonKey.generatorSurpriseHint)}
          onClick={() => void surprise()}
        >
          {t(CommonKey.generatorSurprise)}
        </button>{' '}
        <button
          type="button"
          disabled={busy || blocked}
          title={t(CommonKey.generatorHamburgerHint)}
          onClick={() => void hamburger()}
        >
          {t(CommonKey.generatorHamburger)}
        </button>
      </form>

      <div ref={results} className="generator-results" />
      {runs.length > 1 && result && (
        <label className="generator-runs">
          {t(CommonKey.generatorRunsTitle)}{' '}
          <select
            value={runKey(result)}
            onChange={(event) => {
              const run = runs.find((entry) => runKey(entry) === event.target.value);
              if (run === undefined) return;
              setResult(run);
              setChosen(0);
              onSelect(shownCandidate(run.candidates[0], run.request));
            }}
          >
            {!runs.some((entry) => runKey(entry) === runKey(result)) && (
              <option value={runKey(result)}>—</option>
            )}
            {runs.map((run) => (
              <option key={runKey(run)} value={runKey(run)}>
                {t(CommonKey.generatorRunsItem, {
                  route: (run.candidates[0]?.airports ?? [])
                    .map((airport) => airport.ident)
                    .join(' '),
                  seed: run.request.seed,
                })}
              </option>
            ))}
          </select>
        </label>
      )}
      {error !== undefined && (
        <p className="error" role="alert">
          {typeof error === 'string' ? t(CommonKey.generatorFailed, { error }) : error.form}
        </p>
      )}
      {result?.problem && <p className="error">{t(problemKey(result.problem))}</p>}
      {result && (
        <p className="muted">
          {t(CommonKey.generatorSeedUsed, {
            seed: result.request.seed,
            time: formatUtc(result.request.plannedAt, i18n.language),
          })}{' '}
          <button
            type="button"
            className="link"
            onClick={() =>
              update({
                seed: String(result.request.seed),
                plannedAt: result.request.plannedAt.slice(0, MinutePrecision),
              })
            }
          >
            {t(CommonKey.generatorKeepSeed)}
          </button>
        </p>
      )}
      {result && result.candidates.length > 0 && <WeatherCheckBar check={weatherCheck} />}
      {result && result.candidates.length > 0 && <AirspaceCheckBar check={airspaceCheck} />}
      <FieldFoodBar check={foodCheck} />
      {result && result.candidates.length > 0 && (
        <ol className="candidates">
          {weatherCheck.order.map((index) => {
            const candidate = result.candidates[index];
            if (candidate === undefined) return null;
            const weather = weatherCheck.weather?.[index];
            const airspaces = airspaceCheck.airspaces?.[index];
            const field = turnField(candidate, result.request.topology);
            const food = field === undefined ? undefined : foodCheck.food?.get(field);
            return (
              <Candidate
                // A new route is a new card: its name and save message start afresh.
                key={candidateKey(result.request, candidate, index)}
                candidate={candidate}
                {...(weather === undefined ? {} : { weather })}
                {...(airspaces === undefined ? {} : { airspaces })}
                {...(food === undefined ? {} : { food })}
                request={result.request}
                rank={index + 1}
                selected={index === chosen}
                onSelect={() => {
                  setChosen(index);
                  onSelect(shownCandidate(candidate, result.request));
                }}
                onSaved={onSaved}
              />
            );
          })}
        </ol>
      )}
      {result &&
        result.candidates.length > 0 &&
        hybridCandidateCount(hybridRuns(result, runs)) > 1 && (
          <HybridBuilder
            // A new run starts the pieces afresh.
            key={runKey(result)}
            runs={hybridRuns(result, runs)}
            onShow={onSelect}
            onSaved={onSaved}
          />
        )}
    </section>
  );
}

function Candidate({
  candidate,
  weather,
  airspaces,
  food,
  request,
  rank,
  selected,
  onSelect,
  onSaved,
}: {
  candidate: RouteCandidate;
  /** The weather check's finding, once checked. */
  weather?: CandidateWeather;
  /** The airspace check's finding, once checked. */
  airspaces?: CandidateAirspaces;
  /** Places to eat at the field of an out-and-back, once looked up. */
  food?: FieldFood;
  request: GeneratorRequest;
  rank: number;
  selected: boolean;
  onSelect: () => void;
  onSaved: (tour: Tour) => void;
}) {
  const { t, i18n } = useTranslation();
  const { score } = candidate;
  const topology = request.topology;
  const [name, setName] = useState(() => defaultTourName(candidate, topology, t, i18n.language));
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ text: string; error: boolean }>();
  const save = async (): Promise<void> => {
    setSaving(true);
    try {
      const tour = await api.saveTour(
        name.trim(),
        request,
        rank,
        defaultTourDescription(candidate),
      );
      setSaveMessage({ text: t(CommonKey.toursSaved, { name: tour.name }), error: false });
      onSaved(tour);
    } catch (failure) {
      setSaveMessage({
        text: errorText(failure, t),
        error: true,
      });
    } finally {
      setSaving(false);
    }
  };
  return (
    <li className={selected ? 'selected' : undefined}>
      <button type="button" className="link" onClick={onSelect}>
        {routeStops(candidate).map((stop, index) => (
          <span key={index} className="route-stop">
            {index > 0 && ' → '}
            <code>{stop.ident}</code>
            {stop.name !== undefined && <span className="route-name"> {stop.name}</span>}
          </span>
        ))}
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
      {weather !== undefined && <WeatherSummary weather={weather} />}
      {airspaces !== undefined && <AirspaceSummary found={airspaces} />}
      {food !== undefined && <FieldFoodLine food={food} />}
      <WarningList warnings={candidate.warnings} />
      <InstallFirst idents={candidate.airports.map((airport) => airport.ident)} />
      {selected && (
        <>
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
            <button type="submit" disabled={saving || name.trim() === ''}>
              {t(CommonKey.toursSaveAs)}
            </button>
            {saveMessage && (
              <span className={saveMessage.error ? 'error' : 'muted'}> {saveMessage.text}</span>
            )}
          </form>
          {weather !== undefined && <WeatherLegs weather={weather} />}
          <p>{tourDescription(candidate, topology, t)}</p>
          <p className="muted">
            {t(CommonKey.generatorScoreParts, {
              legFit: Math.round(score.legFit),
              variety: Math.round(score.variety),
              scenery: Math.round(score.scenery),
              gaSuitability: Math.round(score.gaSuitability),
              alternates: Math.round(score.alternates),
              spread: Math.round(score.spread),
              daylight: Math.round(score.daylight),
            })}
            {score.sights !== undefined &&
              ` · ${t(CommonKey.generatorScoreSights, { sights: Math.round(score.sights) })}`}
          </p>
          <LegTable
            legs={candidate.legs}
            airports={candidate.airports}
            visualRules={AircraftClasses[request.aircraftClass].visualRules}
            {...(topology === RouteTopology.hubAndSpoke
              ? { spokes: legSpokes(candidate.airports.map((airport) => airport.ident)) }
              : {})}
          />
        </>
      )}
    </li>
  );
}
