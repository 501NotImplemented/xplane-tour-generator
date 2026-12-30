/**
 * Country Grand Tour (plan, section 3.10): every airport of a country or of
 * some of its regions, flown in parts; each part is a tour of the library.
 * The form shows what the grand tour would be before anything is saved;
 * an opened grand tour shows its progress, on the map too.
 */
import { LabelText } from './HintTip';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AircraftClassId,
  FolderScenery,
  AircraftClasses,
  CommonKey,
  GrandStageBy,
  GrandTourExamples,
  GrandTargetStatus,
  GrandTourLimit,
  type GrandTourView,
} from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import { useCountryOptions } from './AirportFilters';
import { AirportPicker } from './AirportPicker';
import {
  api,
  coverUrl,
  type GrandTourPreview,
  type GrandTourRequestBody,
  type GrandTourSummary,
} from './api-client';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import type { DrawnCorner } from './map/draw-layers';
import type { DrawnRoute } from './map/route-layers';
import { byRegionLabel, regionLabel } from './region-label';
import { drawnTour } from './tour-view';
import { SeriesCard } from './SeriesCard';
import { FolderScenerySelect } from './FolderScenerySelect';
import { InstallFirst } from './InstallFirst';
import { AircraftClassKeys, customsHint } from './generator-form';
import { countryNamer, shortRoute } from './tour-list-view';

const MinutesPerHour = 60;
/** How a new grand tour is made: an area's airports, or tours from a template. */
const NewKind = { area: 'area', series: 'series' } as const;
/** Which part of the grand tours a card shows. */
export const GrandPart = { create: 'create', library: 'library' } as const;
export type GrandPart = (typeof GrandPart)[keyof typeof GrandPart];
type NewKind = (typeof NewKind)[keyof typeof NewKind];
/** Countries named on a grand tour's row; the rest are counted. */
const MaxRowCountries = 6;

interface GrandForm {
  readonly country: string;
  readonly regions: readonly string[];
  readonly aircraftClass: AircraftClassId;
  readonly start: string;
  readonly returnHome: boolean;
  readonly stageLegs: number;
  readonly stageBy: GrandStageBy;
  readonly stageHours: number;
  readonly skipVisited: boolean;
  readonly onlyInstalledScenery: boolean;
  readonly folderScenery: FolderScenery;
  readonly clearCustoms: boolean;
  readonly name: string;
}

const EmptyForm: GrandForm = {
  country: '',
  regions: [],
  aircraftClass: AircraftClassId.lightPiston,
  start: '',
  returnHome: true,
  stageLegs: GrandTourLimit.defaultStageLegs,
  stageBy: GrandStageBy.legs,
  stageHours: GrandTourLimit.defaultStageHours,
  skipVisited: true,
  onlyInstalledScenery: false,
  folderScenery: FolderScenery.prefer,
  // As in the generator: on by default.
  clearCustoms: true,
  name: '',
};

/** Corners a drawn area needs. */
const hasArea = (area: readonly DrawnCorner[]): boolean =>
  area.length >= GrandTourLimit.minPolygonPoints;

const requestOf = (form: GrandForm, area: readonly DrawnCorner[] = []): GrandTourRequestBody => ({
  countries: form.country === '' ? [] : [form.country],
  ...(hasArea(area)
    ? {
        polygon: area
          .slice(0, GrandTourLimit.maxPolygonPoints)
          .map(([longitude, latitude]) => [longitude, latitude] as const),
      }
    : {}),
  regions: [...form.regions],
  aircraftClass: form.aircraftClass,
  start: form.start.trim().toUpperCase(),
  returnHome: form.returnHome,
  stageLegs: form.stageLegs,
  stageBy: form.stageBy,
  stageHours: form.stageHours,
  skipVisited: form.skipVisited,
  onlyInstalledScenery: form.onlyInstalledScenery,
  folderScenery: form.folderScenery,
  allowClosed: false,
  allowMilitary: false,
  clearCustoms: form.clearCustoms,
});

/**
 * The whole grand tour on the map: targets by status, the current part as
 * the route, the other parts as thin lines (flown ones in the visited colour).
 */
export function drawnGrandTour(view: GrandTourView, part?: number): DrawnRoute {
  const byIdent = new Map(view.targets.map((target) => [target.ident, target]));
  if (view.start !== null) byIdent.set(view.start.ident, view.start);
  const shown = view.stages.find((stage) => stage.number === (part ?? view.currentStage));
  const airports = (shown?.idents ?? []).flatMap((ident) => {
    const airport = byIdent.get(ident);
    return airport === undefined
      ? []
      : [
          {
            ident,
            name: airport.name,
            latitude: airport.latitude,
            longitude: airport.longitude,
          },
        ];
  });
  const { countries, regions } = view.grandTour.request;
  if (view.airline !== undefined && part === undefined) {
    // An airline tour: the whole network, flown routes apart from the rest.
    const routes = view.airline.routes;
    return {
      airports: [...byIdent.values()].map((target) => ({
        ident: target.ident,
        name: target.name,
        latitude: target.latitude,
        longitude: target.longitude,
      })),
      legs: [],
      segments: routes.filter((route) => !route.flown).map((route) => [route.from, route.to]),
      doneSegments: routes.filter((route) => route.flown).map((route) => [route.from, route.to]),
      key: `grand-${view.grandTour.id}`,
    };
  }
  // The other parts as thin lines: the whole grand tour shows, the part drawn stands out.
  const context = view.stages
    .filter((stage) => stage !== shown)
    .map((stage) => ({
      points: stage.idents.flatMap((ident) => {
        const airport = byIdent.get(ident);
        return airport === undefined ? [] : [[airport.longitude, airport.latitude] as const];
      }),
      done: stage.legs > 0 && stage.completedLegs >= stage.legs,
    }));
  return {
    airports,
    legs: [],
    targets: part === undefined ? view.targets : [],
    ...(part === undefined ? { context } : {}),
    // The regions when the grand tour keeps to some, else its countries.
    areas: regions.length > 0 ? regions : countries,
  };
}

export function GrandTourCard({
  onShow,
  onOpenTour,
  onToursChanged,
  refreshedAt,
  area,
  drawing,
  onDrawing,
  onArea,
  openRequest,
  part,
  onCreated,
  onNew,
  revision,
}: {
  /** Changes when tours were saved elsewhere (a grand tour made in Planning): the list reloads. */
  readonly revision?: number;
  /**
   * `create`: the page that makes a grand tour (in Planning); `library`:
   * the grand tours made, opened with their progress (in Tours).
   */
  readonly part: GrandPart;
  /** A grand tour was made in the create part: it opens in the library. */
  readonly onCreated?: (id: string) => void;
  /** The library is empty, or the pilot wants another: go to the create part. */
  readonly onNew?: () => void;
  readonly onShow: (route: DrawnRoute | undefined) => void;
  /** A grand tour saved elsewhere to open; each new request opens it, the list reloads. */
  readonly openRequest?: { readonly id: string } | undefined;
  readonly onOpenTour: (id: string) => void;
  /** Creating or replanning saves part tours; the tours list reloads. */
  readonly onToursChanged: () => void;
  readonly refreshedAt: string | undefined;
  /** The area drawn on the map, corners as [longitude, latitude]. */
  readonly area: readonly DrawnCorner[];
  /** While true, clicks on the map add corners. */
  readonly drawing: boolean;
  readonly onDrawing: (drawing: boolean) => void;
  readonly onArea: (corners: readonly DrawnCorner[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const countries = useCountryOptions(i18n.language, refreshedAt);
  const countryName = useMemo(() => countryNamer(i18n.language), [i18n.language]);
  const [list, setList] = useState<readonly GrandTourSummary[]>([]);
  const [opened, setOpened] = useState<GrandTourView>();
  const [form, setForm] = useState<GrandForm>(EmptyForm);
  const [preview, setPreview] = useState<GrandTourPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [newKind, setNewKind] = useState<NewKind>(NewKind.area);

  const reload = useCallback(async () => {
    setList((await api.grandTours()).grandTours);
  }, []);
  useEffect(() => {
    void reload().catch(() => undefined);
  }, [reload, revision]);

  const update = (change: Partial<GrandForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setPreview(undefined);
  };

  // A changed area makes the preview stale.
  useEffect(() => setPreview(undefined), [area]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const open = (view: GrandTourView) => {
    if (part === GrandPart.create) {
      // Made here, looked after in the library.
      onShow(undefined);
      onCreated?.(view.grandTour.id);
      return;
    }
    setOpened(view);
    onShow(drawnGrandTour(view));
  };

  /** After a series was saved: its grand tour, fresh, opened in the list. */
  const openSeries = async (seriesId: string) => {
    const fresh = (await api.grandTours()).grandTours;
    setList(fresh);
    const entry = fresh.find((item) => item.series === seriesId);
    if (entry !== undefined) open(await api.grandTour(entry.id));
  };

  useEffect(() => {
    if (openRequest === undefined) return;
    void run(async () => {
      open(await api.grandTour(openRequest.id));
      await reload();
    });
    // Only a new request opens; run and open are new on every render.
  }, [openRequest, reload]);

  const hours = (minutes: number) => Math.round(minutes / MinutesPerHour);
  const number = (value: number) => value.toLocaleString(i18n.language);

  return (
    <section className="card grand-tour">
      <h2>{t(part === GrandPart.create ? CommonKey.grandNew : CommonKey.grandTitle)}</h2>
      {part === GrandPart.create && <p className="muted">{t(CommonKey.grandIntro)}</p>}

      {part === GrandPart.library && (
        <>
          <p className="card-actions">
            {onNew !== undefined && (
              <button type="button" className="primary" onClick={onNew}>
                {t(CommonKey.grandNew)}
              </button>
            )}{' '}
          </p>
          {list.length === 0 && <p className="muted">{t(CommonKey.grandNone)}</p>}

          {list.length > 0 && (
            <ul className="tour-list grand-list">
              {list.map((entry) => (
                <GrandRow
                  key={entry.id}
                  entry={entry}
                  open={opened?.grandTour.id === entry.id}
                  countryName={countryName}
                  onOpen={() => void run(async () => open(await api.grandTour(entry.id)))}
                />
              ))}
            </ul>
          )}

          {opened !== undefined && (
            <GrandProgress
              view={opened}
              busy={busy}
              onShow={onShow}
              onOpenTour={onOpenTour}
              onReplan={() =>
                void run(async () => {
                  const ok = await confirm({
                    message: t(CommonKey.grandReplanConfirm),
                    action: t(CommonKey.grandReplan),
                  });
                  if (!ok) return;
                  open(await api.replanGrandTour(opened.grandTour.id));
                  onToursChanged();
                  await reload();
                })
              }
              onRemove={() =>
                void run(async () => {
                  const ok = await confirm({
                    message: t(CommonKey.grandDeleteConfirm, { name: opened.grandTour.name }),
                    action: t(CommonKey.grandDelete),
                    danger: true,
                  });
                  if (!ok) return;
                  await api.removeGrandTour(opened.grandTour.id);
                  setOpened(undefined);
                  onShow(undefined);
                  await reload();
                })
              }
            />
          )}
          {opened?.grandTour.series !== undefined && (
            <SeriesCard
              embedded={{
                openId: opened.grandTour.series.id,
                onChanged: (seriesId) => void run(() => openSeries(seriesId)),
              }}
              onShow={onShow}
              onOpenTour={onOpenTour}
              onToursChanged={onToursChanged}
              refreshedAt={refreshedAt}
            />
          )}
        </>
      )}

      {part === GrandPart.create && (
        <div className="grand-new">
          <p className="grand-kind" role="radiogroup">
            {Object.values(NewKind).map((kind) => (
              <label key={kind}>
                <input
                  type="radio"
                  name="grand-kind"
                  checked={newKind === kind}
                  onChange={() => {
                    setNewKind(kind);
                    setPreview(undefined);
                    onShow(undefined);
                  }}
                />{' '}
                {t(kind === NewKind.area ? CommonKey.grandKindArea : CommonKey.grandKindSeries)}
              </label>
            ))}
          </p>
          {newKind === NewKind.series ? (
            <>
              <p className="muted small">{t(CommonKey.grandKindSeriesHint)}</p>
              <SeriesCard
                embedded={{ onChanged: (seriesId) => void run(() => openSeries(seriesId)) }}
                onShow={onShow}
                onOpenTour={onOpenTour}
                onToursChanged={onToursChanged}
                refreshedAt={refreshedAt}
              />
            </>
          ) : (
            <>
              <form
                className="grand-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () =>
                    setPreview(await api.grandTourPreview(requestOf(form, area))),
                  );
                }}
              >
                <label>
                  {t(CommonKey.grandExample)}{' '}
                  <select
                    value=""
                    onChange={(event) => {
                      const example = GrandTourExamples.find(
                        (item) => item.id === event.target.value,
                      );
                      if (example === undefined) return;
                      const { request } = example;
                      update({
                        country: request.countries[0],
                        regions: [],
                        aircraftClass: request.aircraftClass,
                        start: request.start,
                        returnHome: request.returnHome,
                        stageLegs: request.stageLegs,
                        stageBy: request.stageBy,
                        stageHours:
                          'stageHours' in request
                            ? request.stageHours
                            : GrandTourLimit.defaultStageHours,
                        skipVisited: request.skipVisited,
                        onlyInstalledScenery: request.onlyInstalledScenery,
                        clearCustoms: form.clearCustoms,
                        name: t(`grand.examples.${example.id}`),
                      });
                    }}
                  >
                    <option value="">—</option>
                    {GrandTourExamples.map((example) => (
                      <option key={example.id} value={example.id}>
                        {t(`grand.examples.${example.id}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t(CommonKey.grandCountry)}{' '}
                  <select
                    required={!hasArea(area)}
                    value={form.country}
                    onChange={(event) => update({ country: event.target.value, regions: [] })}
                  >
                    <option value="">—</option>
                    {countries.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.name}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset className="grand-area">
                  <legend>{t(CommonKey.grandArea)}</legend>
                  <p className="muted small">
                    {drawing
                      ? t(CommonKey.grandAreaDrawingHint)
                      : hasArea(area)
                        ? t(CommonKey.grandAreaCorners, { count: area.length })
                        : t(CommonKey.grandAreaHint)}
                  </p>
                  <button type="button" aria-pressed={drawing} onClick={() => onDrawing(!drawing)}>
                    {t(drawing ? CommonKey.grandAreaDone : CommonKey.grandAreaDraw)}
                  </button>{' '}
                  <button
                    type="button"
                    disabled={area.length === 0}
                    onClick={() => onArea(area.slice(0, -1))}
                  >
                    {t(CommonKey.grandAreaUndo)}
                  </button>{' '}
                  <button
                    type="button"
                    disabled={area.length === 0}
                    onClick={() => {
                      onArea([]);
                      onDrawing(false);
                    }}
                  >
                    {t(CommonKey.grandAreaClear)}
                  </button>
                </fieldset>
                <AircraftClassSelect
                  value={form.aircraftClass}
                  onChange={(id) => update({ aircraftClass: id })}
                />
                <label title={t(CommonKey.grandStartHint)}>
                  {t(CommonKey.grandStart)}{' '}
                  <AirportPicker
                    required
                    value={form.start}
                    placeholder="UKLL"
                    onChange={(start) => update({ start })}
                  />
                </label>
                <label>
                  <LabelText
                    text={t(CommonKey.grandStageBy)}
                    hint={t(CommonKey.grandStageByHint)}
                  />{' '}
                  <select
                    value={form.stageBy}
                    onChange={(event) => update({ stageBy: event.target.value as GrandStageBy })}
                  >
                    <option value={GrandStageBy.legs}>{t(CommonKey.grandStageByLegs)}</option>
                    <option value={GrandStageBy.hours}>{t(CommonKey.grandStageByHours)}</option>
                    <option value={GrandStageBy.region}>{t(CommonKey.grandStageByRegion)}</option>
                  </select>
                </label>
                {form.stageBy === GrandStageBy.hours && (
                  <label>
                    {t(CommonKey.grandStageHours)}{' '}
                    <input
                      type="number"
                      min={GrandTourLimit.minStageHours}
                      max={GrandTourLimit.maxStageHours}
                      step={0.5}
                      value={form.stageHours}
                      onChange={(event) => update({ stageHours: Number(event.target.value) })}
                    />
                  </label>
                )}
                <label
                  title={
                    form.stageBy === GrandStageBy.legs ? undefined : t(CommonKey.grandStageMaxHint)
                  }
                >
                  {t(
                    form.stageBy === GrandStageBy.legs
                      ? CommonKey.grandStageLegs
                      : CommonKey.grandStageMaxLegs,
                  )}{' '}
                  <input
                    type="number"
                    min={GrandTourLimit.minStageLegs}
                    max={GrandTourLimit.maxStageLegs}
                    value={form.stageLegs}
                    onChange={(event) => update({ stageLegs: Number(event.target.value) })}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.returnHome}
                    onChange={(event) => update({ returnHome: event.target.checked })}
                  />{' '}
                  {t(CommonKey.grandReturnHome)}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.skipVisited}
                    onChange={(event) => update({ skipVisited: event.target.checked })}
                  />{' '}
                  {t(CommonKey.grandSkipVisited)}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.onlyInstalledScenery}
                    onChange={(event) => update({ onlyInstalledScenery: event.target.checked })}
                  />{' '}
                  {t(CommonKey.grandOnlyScenery)}
                </label>
                <FolderScenerySelect
                  value={form.folderScenery}
                  onChange={(folderScenery) => update({ folderScenery })}
                />
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.clearCustoms}
                    onChange={(event) => update({ clearCustoms: event.target.checked })}
                  />
                  <LabelText
                    text={t(CommonKey.generatorClearCustoms)}
                    hint={customsHint(t, i18n.language)}
                  />
                </label>
                <p className="wide">
                  <button type="submit" className="primary" disabled={busy}>
                    {t(CommonKey.generatorGenerate)}
                  </button>
                </p>
              </form>

              {preview !== undefined && (
                <div className="grand-preview">
                  <p>
                    <strong>{t(CommonKey.grandAirports, { count: preview.targets.length })}</strong>
                    {', '}
                    {t(CommonKey.grandParts, { count: preview.stages.length })}
                    {', '}
                    {t(CommonKey.grandLegs, { count: preview.legs })}
                    {', '}
                    {t(CommonKey.grandDistance, {
                      distance: number(Math.round(preview.distanceNm)),
                      hours: number(hours(preview.flightMinutes)),
                    })}
                  </p>
                  <p className="muted small">
                    {t(CommonKey.grandCruiseNote, {
                      speed: AircraftClasses[preview.request.aircraftClass].cruiseKts,
                    })}
                  </p>
                  <InstallFirst idents={preview.targets} />
                  {preview.skippedVisited > 0 && (
                    <p className="muted">
                      {t(CommonKey.grandSkipped, { count: preview.skippedVisited })}
                    </p>
                  )}
                  {preview.connectors > preview.customsStops && (
                    <p className="muted">
                      {t(CommonKey.grandConnectors, {
                        count: preview.connectors - preview.customsStops,
                      })}
                    </p>
                  )}
                  {preview.customsStops > 0 && (
                    <p className="muted">
                      {t(CommonKey.grandCustomsStops, { count: preview.customsStops })}
                    </p>
                  )}
                  {preview.unreachable.length > 0 && (
                    <p className="warning-text">
                      {t(CommonKey.grandUnreachable, {
                        count: preview.unreachable.length,
                        list: preview.unreachable.join(', '),
                      })}
                    </p>
                  )}
                  {preview.regions.length > 1 && (
                    <fieldset className="grand-regions">
                      <legend>{t(CommonKey.grandRegions)}</legend>
                      <p className="muted small">{t(CommonKey.grandRegionsHint)}</p>
                      {byRegionLabel(preview.regions, t, i18n.language).map((region) => (
                        <label key={region.code} className="check" title={region.code}>
                          <input
                            type="checkbox"
                            checked={form.regions.includes(region.code)}
                            onChange={(event) =>
                              update({
                                regions: event.target.checked
                                  ? [...form.regions, region.code]
                                  : form.regions.filter((code) => code !== region.code),
                              })
                            }
                          />{' '}
                          {regionLabel(region, t)} ({region.count})
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {preview.stages.length > 0 && (
                    <form
                      className="grand-create"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void run(async () => {
                          const country =
                            countries.find((entry) => entry.code === form.country)?.name ??
                            form.country;
                          const name =
                            form.name.trim() ||
                            (form.country === ''
                              ? t(CommonKey.grandDefaultAreaName)
                              : t(CommonKey.grandDefaultName, { country }));
                          const view = await api.createGrandTour({
                            ...requestOf(form, area),
                            name,
                          });
                          setPreview(undefined);
                          setForm(EmptyForm);
                          onArea([]);
                          onDrawing(false);
                          open(view);
                          onToursChanged();
                          await reload();
                        });
                      }}
                    >
                      <label>
                        {t(CommonKey.grandName)}{' '}
                        <input
                          value={form.name}
                          maxLength={GrandTourLimit.maxNameLength}
                          placeholder={t(CommonKey.grandNamePlaceholder)}
                          onChange={(event) => setForm({ ...form, name: event.target.value })}
                        />
                      </label>{' '}
                      <button type="submit" className="primary" disabled={busy}>
                        {t(CommonKey.grandCreate, { count: preview.stages.length })}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {busy && <p className="muted">{t(CommonKey.grandWorking)}</p>}
      {error !== undefined && <p className="error">{error}</p>}
    </section>
  );
}

function GrandProgress({
  view,
  busy,
  onShow,
  onOpenTour,
  onReplan,
  onRemove,
}: {
  readonly view: GrandTourView;
  readonly busy: boolean;
  readonly onShow: (route: DrawnRoute | undefined) => void;
  readonly onOpenTour: (id: string) => void;
  readonly onReplan: () => void;
  readonly onRemove: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { counts } = view;
  const unreachable = view.grandTour.unreachable;
  return (
    <div className="grand-progress">
      <h3>{view.grandTour.name}</h3>
      {view.grandTour.authored !== undefined && (
        <p className="muted">
          {t(CommonKey.grandAuthored, { source: view.grandTour.authored.source })}
          {view.grandTour.authored.url !== undefined && (
            <>
              {' '}
              <a href={view.grandTour.authored.url} target="_blank" rel="noreferrer">
                {t(CommonKey.grandAuthoredPage)}
              </a>
            </>
          )}
        </p>
      )}
      {view.airline !== undefined && (
        <>
          <progress max={Math.max(1, view.airline.total)} value={view.airline.flown} />
          <p>
            <strong>
              {t(CommonKey.grandRoutesFlown, {
                flown: view.airline.flown,
                total: view.airline.total,
                percent: view.airline.percent,
              })}
            </strong>{' '}
            <span className="muted small">{t(CommonKey.grandRoutesFlownHint)}</span>
          </p>
          {view.grandTour.airline?.source !== undefined && (
            <p className="muted small">
              {t(CommonKey.grandRoutesSource, { source: view.grandTour.airline.source })}
            </p>
          )}
        </>
      )}
      <progress max={Math.max(1, counts.total)} value={counts.visited} />
      <p>
        {t(CommonKey.grandVisited, {
          visited: counts.visited,
          total: counts.total,
          percent: counts.percent,
        })}
      </p>
      <ul className="grand-legend small">
        <li className={`status-${GrandTargetStatus.visited}`}>
          {t(CommonKey.grandStatusVisited, { count: counts.visited })}
        </li>
        <li className={`status-${GrandTargetStatus.planned}`}>
          {t(CommonKey.grandStatusPlanned, { count: counts.planned })}
        </li>
        <li className={`status-${GrandTargetStatus.remaining}`}>
          {t(CommonKey.grandStatusRemaining, { count: counts.remaining })}
        </li>
      </ul>
      {unreachable.length > 0 && (
        <p className="warning-text small">
          {t(CommonKey.grandUnreachable, {
            count: unreachable.length,
            list: unreachable.join(', '),
          })}
        </p>
      )}
      {view.regions.length > 1 && (
        <details>
          <summary>{t(CommonKey.grandByRegion)}</summary>
          <ul className="grand-region-list small">
            {byRegionLabel(view.regions, t, i18n.language).map((region) => (
              <li key={region.code} title={region.code}>
                <span>{regionLabel(region, t)}</span>{' '}
                <span className="figure">
                  {region.visited}/{region.total}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="card-actions">
        <button type="button" onClick={() => onShow(drawnGrandTour(view))}>
          {t(CommonKey.grandShowAll)}
        </button>{' '}
        {view.grandTour.authored === undefined && view.grandTour.series === undefined && (
          <>
            <button
              type="button"
              disabled={busy}
              title={t(CommonKey.grandReplanHint)}
              onClick={onReplan}
            >
              {t(CommonKey.grandReplan)}
            </button>{' '}
          </>
        )}
        <a
          className="button"
          href={api.grandBookletUrl(view.grandTour.id, i18n.language)}
          target="_blank"
          rel="noreferrer"
        >
          {t(CommonKey.grandBooklet)}
        </a>{' '}
        <a
          className="button"
          href={api.grandTourPackageUrl(view.grandTour.id)}
          title={t(CommonKey.grandDownloadHint)}
          download
        >
          {t(CommonKey.grandDownload)}
        </a>{' '}
        <button type="button" className="danger" disabled={busy} onClick={onRemove}>
          {t(CommonKey.grandDelete)}
        </button>
      </p>
      <ol className="grand-parts">
        {view.stages.map((stage) => {
          const done = stage.status !== null && stage.completedLegs >= stage.legs;
          return (
            <li
              key={stage.tourId}
              className={stage.number === view.currentStage ? 'current' : done ? 'done' : ''}
            >
              <span>
                {t(CommonKey.grandPart, { number: stage.number })}: {stage.idents[0]} →{' '}
                {stage.idents.at(-1)}{' '}
                <span className="muted small">
                  {stage.status === null
                    ? t(CommonKey.grandPartMissing)
                    : t(CommonKey.grandPartLegs, { done: stage.completedLegs, count: stage.legs })}
                </span>
              </span>{' '}
              {stage.status !== null && (
                <>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      void api
                        .tour(stage.tourId)
                        .then((tour) => onShow(drawnTour(tour)))
                        .catch(() => onShow(drawnGrandTour(view, stage.number)))
                    }
                  >
                    {t(CommonKey.grandShowPart)}
                  </button>{' '}
                  <button type="button" className="link" onClick={() => onOpenTour(stage.tourId)}>
                    {t(CommonKey.grandOpenPart)}
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A grand tour in the list, as a tour is in Tours: picture, route, figures. */
function GrandRow({
  entry,
  open,
  countryName,
  onOpen,
}: {
  readonly entry: GrandTourSummary;
  readonly open: boolean;
  readonly countryName: (code: string) => string;
  readonly onOpen: () => void;
}) {
  const { t } = useTranslation();
  const route = shortRoute(entry.route);
  const pictured = entry.pictureTour;
  return (
    <li className={open ? 'selected tour-row' : 'tour-row'}>
      {pictured?.cover !== undefined ? (
        <img className="tour-thumb" src={coverUrl(pictured.id, pictured.cover.version)} alt="" />
      ) : (
        pictured?.picture != null && (
          <img
            className="tour-thumb"
            src={pictured.picture.imageUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        )
      )}
      <button type="button" className="link" aria-current={open} onClick={onOpen}>
        {entry.name}
      </button>
      {entry.route.length > 0 && (
        <span className="tour-row-route">
          <code className="tour-route-idents" title={entry.route.join(' ')}>
            {route.idents.join(' ')}
          </code>
          {route.hidden > 0 && (
            <span className="muted" title={entry.route.join(' ')}>
              {' '}
              {t(CommonKey.toursRouteHidden, { count: route.hidden })}
            </span>
          )}
        </span>
      )}
      <span className="muted tour-row-facts">
        {t(CommonKey.generatorSummary, { count: entry.legs, distance: Math.round(entry.totalNm) })}
        {' · '}
        {t(CommonKey.grandParts, { count: entry.stages })}
        {entry.aircraftClass !== undefined && ` · ${t(AircraftClassKeys[entry.aircraftClass])}`}
        {entry.stopCountries.length > 0 &&
          ` · ${entry.stopCountries.slice(0, MaxRowCountries).map(countryName).join(', ')}` +
            (entry.stopCountries.length > MaxRowCountries
              ? ` +${entry.stopCountries.length - MaxRowCountries}`
              : '')}
        {' · '}
        {t(CommonKey.grandListFlown, { flown: entry.legsFlown, total: entry.legs })}
        {entry.airline !== undefined && ` · ${entry.airline}`}
        {entry.authored !== undefined && ` · ${t(CommonKey.grandListAuthored)}`}
        {entry.series !== undefined && ` · ${t(CommonKey.grandListSeries)}`}
      </span>
    </li>
  );
}
