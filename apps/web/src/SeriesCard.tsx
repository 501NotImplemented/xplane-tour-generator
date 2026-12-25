/**
 * Tour series (plan, section 13): many tours from one template. The form
 * makes the tours for review; the pilot unticks the ones not wanted and
 * saves the rest, each an ordinary tour of the library. A saved series
 * keeps its template, so more tours can be made later.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { customsHint } from './generator-form';
import {
  AircraftClassId,
  FolderScenery,
  CommonKey,
  SeriesPresets,
  type SeriesPreset,
  GeneratorLimit,
  RouteTopology,
  SeriesLimit,
  StopSurface,
  type SeriesEntry,
} from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import { useCountryOptions } from './AirportFilters';
import {
  api,
  type SeriesPreview,
  type SeriesSummary,
  type SeriesTemplateBody,
  type SeriesView,
} from './api-client';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import { FolderScenerySelect } from './FolderScenerySelect';
import { InstallFirst } from './InstallFirst';
import type { DrawnRoute } from './map/route-layers';
import { drawnTour } from './tour-view';

export interface SeriesForm {
  readonly name: string;
  readonly country: string;
  readonly aircraftClass: AircraftClassId;
  readonly topology: RouteTopology;
  readonly stops: number;
  readonly spokeStops: number;
  readonly base: string;
  readonly radiusNm: string;
  readonly departures: string;
  readonly count: number;
  readonly surface: StopSurface | '';
  readonly sceneryOnly: boolean;
  readonly folderScenery: FolderScenery;
  readonly clearCustoms: boolean;
  readonly distinctStops: boolean;
  readonly skipVisited: boolean;
}

const DefaultStops = 3;

export const EmptyForm: SeriesForm = {
  name: '',
  country: '',
  aircraftClass: AircraftClassId.lightPiston,
  topology: RouteTopology.radialLoop,
  stops: DefaultStops,
  spokeStops: GeneratorLimit.defaultSpokeStops,
  base: '',
  radiusNm: '',
  departures: '',
  count: SeriesLimit.defaultTours,
  surface: '',
  sceneryOnly: false,
  folderScenery: FolderScenery.prefer,
  clearCustoms: true,
  distinctStops: true,
  skipVisited: false,
};

const SurfaceKeys: Readonly<Record<StopSurface, CommonKey>> = {
  paved: CommonKey.airportsSurfacePaved,
  unpaved: CommonKey.airportsSurfaceUnpaved,
};

const identsOf = (text: string): string[] =>
  text
    .split(/[\s,;]+/)
    .map((ident) => ident.trim().toUpperCase())
    .filter((ident) => ident !== '');

/** The form as a built-in template fills it; `name` in the UI language. */
export function presetForm(preset: SeriesPreset, name: string): Partial<SeriesForm> {
  const { template } = preset;
  return {
    name,
    country: template.countries[0] ?? '',
    aircraftClass: template.aircraftClass,
    topology: template.topology,
    stops: template.stops,
    base: 'base' in template ? template.base : '',
    radiusNm: 'radiusNm' in template ? String(template.radiusNm) : '',
    departures: template.departures.join(' '),
    surface: 'stopSurface' in template ? template.stopSurface : '',
    sceneryOnly: template.sceneryOnly,
    clearCustoms: template.clearCustoms,
    distinctStops: template.distinctStops,
    skipVisited: template.skipVisited,
  };
}

export function templateOf(form: SeriesForm): SeriesTemplateBody | undefined {
  const base = form.base.trim().toUpperCase();
  const radius = Number(form.radiusNm);
  const area = base !== '' && radius > 0;
  const departures = identsOf(form.departures);
  if (form.country === '' && !area && departures.length === 0) return undefined;
  const hub = form.topology === RouteTopology.hubAndSpoke;
  return {
    name: form.name.trim(),
    aircraftClass: form.aircraftClass,
    topology: form.topology,
    stops: form.stops,
    ...(hub ? { spokeStops: form.spokeStops } : {}),
    countries: form.country === '' ? [] : [form.country],
    ...(area ? { base, radiusNm: radius } : {}),
    departures,
    ...(form.surface === '' ? {} : { stopSurface: form.surface }),
    sceneryOnly: form.sceneryOnly,
    folderScenery: form.folderScenery,
    clearCustoms: form.clearCustoms,
    distinctStops: form.distinctStops,
    skipVisited: form.skipVisited,
    allowClosed: false,
    allowMilitary: false,
  };
}

const withRoute = (entries: readonly SeriesEntry[]): number[] =>
  entries.filter((entry) => entry.candidate !== null).map((entry) => entry.index);

export function SeriesCard({
  onShow,
  onOpenTour,
  onToursChanged,
  refreshedAt,
  embedded,
}: {
  /**
   * Inside a grand tour: no list of its own. With `openId`, the series'
   * tools for that grand tour; without, the form for a new series.
   * `onChanged` follows each save, with the series' id.
   */
  readonly embedded?: {
    readonly openId?: string | undefined;
    readonly onChanged: (seriesId: string) => void;
  };
  readonly onShow: (route: DrawnRoute | undefined) => void;
  readonly onOpenTour: (id: string) => void;
  /** Saving makes tours; the tours list reloads. */
  readonly onToursChanged: () => void;
  readonly refreshedAt: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const countries = useCountryOptions(i18n.language, refreshedAt);
  const [list, setList] = useState<readonly SeriesSummary[]>([]);
  const [opened, setOpened] = useState<SeriesView>();
  const [form, setForm] = useState<SeriesForm>(EmptyForm);
  const [preview, setPreview] = useState<SeriesPreview>();
  const [more, setMore] = useState<SeriesPreview>();
  const [moreCount, setMoreCount] = useState<number>(SeriesLimit.defaultTours);
  const [rulesFrom, setRulesFrom] = useState('');
  const [legFrom, setLegFrom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const openId = embedded?.openId;
  const reload = useCallback(async () => {
    if (embedded !== undefined) return;
    setList((await api.seriesList()).series);
  }, [embedded]);
  useEffect(() => {
    void reload().catch(() => undefined);
  }, [reload]);
  useEffect(() => {
    if (openId === undefined) return;
    void api.series(openId).then(
      (view) => {
        setOpened(view);
        setMore(undefined);
      },
      () => setOpened(undefined),
    );
  }, [openId]);
  const changed = (seriesId: string) => embedded?.onChanged(seriesId);

  const update = (change: Partial<SeriesForm>) => {
    setForm((current) => ({ ...current, ...change }));
    setPreview(undefined);
  };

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

  const open = (view: SeriesView | undefined) => {
    setOpened(view);
    setMore(undefined);
    onShow(undefined);
  };

  const hub = form.topology === RouteTopology.hubAndSpoke;

  return (
    <Wrapper embedded={embedded !== undefined}>
      {embedded === undefined && (
        <>
          <h2>{t(CommonKey.seriesTitle)}</h2>
          <p className="muted">{t(CommonKey.seriesIntro)}</p>
        </>
      )}

      {list.length > 0 && (
        <ul className="grand-list">
          {list.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="link"
                aria-current={opened?.series.id === entry.id}
                onClick={() => void run(async () => open(await api.series(entry.id)))}
              >
                {entry.name}
              </button>{' '}
              <span className="muted small">
                {t(CommonKey.seriesTours, { count: entry.tours })}
              </span>
            </li>
          ))}
        </ul>
      )}

      {opened !== undefined && (embedded === undefined || openId !== undefined) && (
        <div className={embedded === undefined ? 'grand-progress' : 'series-tools'}>
          {embedded === undefined && <h3>{opened.series.name}</h3>}
          <ol className="series-tours">
            {opened.tours.map((tour) => (
              <li key={tour.tourId} value={tour.index + 1}>
                <span>
                  {tour.route.join(' → ')}{' '}
                  {!tour.reviewed && tour.status !== null && (
                    <span className="chip not-reviewed" title={t(CommonKey.toursNotReviewedHint)}>
                      {t(CommonKey.toursNotReviewed)}
                    </span>
                  )}{' '}
                  <span className="muted small">
                    {tour.status === null
                      ? t(CommonKey.seriesTourMissing)
                      : t(CommonKey.seriesTourLegs, { done: tour.completedLegs, count: tour.legs })}
                  </span>
                </span>{' '}
                {tour.status !== null && (
                  <>
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        void api
                          .tour(tour.tourId)
                          .then((full) => onShow(drawnTour(full)))
                          .catch(() => undefined)
                      }
                    >
                      {t(CommonKey.seriesShowTour)}
                    </button>{' '}
                    <button type="button" className="link" onClick={() => onOpenTour(tour.tourId)}>
                      {t(CommonKey.seriesOpenTour)}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ol>
          <p className="card-actions">
            <label>
              {t(CommonKey.seriesCount)}{' '}
              <input
                type="number"
                className="series-more-count"
                min={SeriesLimit.minTours}
                max={SeriesLimit.maxTours}
                value={moreCount}
                onChange={(event) => setMoreCount(Number(event.target.value))}
              />
            </label>{' '}
            <button
              type="button"
              disabled={busy}
              title={t(CommonKey.seriesMoreHint)}
              onClick={() =>
                void run(async () => {
                  const next = await api.moreSeries(opened.series.id, moreCount);
                  setMore(next);
                  onShow(
                    next.entries.find((entry) => entry.candidate !== null)?.candidate ?? undefined,
                  );
                })
              }
            >
              {t(CommonKey.seriesMore)}
            </button>{' '}
            {embedded === undefined && (
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const ok = await confirm({
                      message: t(CommonKey.seriesDeleteConfirm, { name: opened.series.name }),
                      action: t(CommonKey.seriesDelete),
                      danger: true,
                    });
                    if (!ok) return;
                    await api.removeSeries(opened.series.id);
                    open(undefined);
                    await reload();
                  })
                }
              >
                {t(CommonKey.seriesDelete)}
              </button>
            )}
          </p>
          <p className="series-rules">
            <label title={t(CommonKey.seriesRulesHint)}>
              {t(CommonKey.seriesRulesFrom)}{' '}
              <select
                value={rulesFrom}
                onChange={(event) => {
                  setRulesFrom(event.target.value);
                  setLegFrom('');
                }}
              >
                <option value="">—</option>
                {opened.tours
                  .filter((tour) => tour.status !== null)
                  .map((tour) => (
                    <option key={tour.tourId} value={tour.tourId}>
                      {t(CommonKey.seriesTour, { number: tour.index + 1 })}
                    </option>
                  ))}
              </select>
            </label>{' '}
            <label title={t(CommonKey.seriesLegRulesHint)}>
              {t(CommonKey.seriesLegRulesFrom)}{' '}
              <select
                value={legFrom}
                disabled={rulesFrom === ''}
                onChange={(event) => setLegFrom(event.target.value)}
              >
                <option value="">—</option>
                {Array.from(
                  { length: opened.tours.find((tour) => tour.tourId === rulesFrom)?.legs ?? 0 },
                  (_, index) => (
                    <option key={index} value={index}>
                      {t(CommonKey.seriesLeg, { number: index + 1 })}
                    </option>
                  ),
                )}
              </select>
            </label>{' '}
            <button
              type="button"
              disabled={busy || rulesFrom === ''}
              onClick={() =>
                void run(async () => {
                  const ok = await confirm({
                    message: t(CommonKey.seriesRulesConfirm),
                    action: t(CommonKey.seriesRulesApply),
                  });
                  if (!ok) return;
                  open(
                    await api.applySeriesRules(
                      opened.series.id,
                      rulesFrom,
                      legFrom === '' ? undefined : Number(legFrom),
                    ),
                  );
                  setRulesFrom('');
                  setLegFrom('');
                  onToursChanged();
                  changed(opened.series.id);
                })
              }
            >
              {t(CommonKey.seriesRulesApply)}
            </button>
            {opened.series.template.rules !== undefined && (
              <span className="muted small"> {t(CommonKey.seriesRulesShared)}</span>
            )}
            {opened.series.template.legRules !== undefined && (
              <span className="muted small"> {t(CommonKey.seriesLegRulesShared)}</span>
            )}
          </p>
          <p>
            <a
              className="button"
              href={api.seriesPackageUrl(opened.series.id)}
              download
              title={t(CommonKey.seriesExportHint)}
            >
              {t(CommonKey.seriesExport)}
            </a>
          </p>
          {more !== undefined && (
            <SeriesEntries
              key={more.entries[0]?.index ?? 0}
              entries={more.entries}
              busy={busy}
              onShow={onShow}
              onSave={(indexes) =>
                void run(async () => {
                  const view = await api.addToSeries(
                    opened.series.id,
                    more.entries.length,
                    indexes,
                  );
                  open(view);
                  onToursChanged();
                  changed(view.series.id);
                  await reload();
                })
              }
            />
          )}
        </div>
      )}

      {openId === undefined && (
        <details className="grand-new" open={list.length === 0 || embedded !== undefined}>
          {embedded === undefined && <summary>{t(CommonKey.seriesNew)}</summary>}
          <form
            className="grand-form"
            onSubmit={(event) => {
              event.preventDefault();
              const template = templateOf(form);
              if (template === undefined) {
                setError(t(CommonKey.seriesNeedArea));
                return;
              }
              void run(async () => {
                const next = await api.previewSeries(template, form.count);
                setPreview(next);
                onShow(
                  next.entries.find((entry) => entry.candidate !== null)?.candidate ?? undefined,
                );
              });
            }}
          >
            <label className="wide">
              {t(CommonKey.seriesPreset)}{' '}
              <select
                value=""
                onChange={(event) => {
                  const preset = SeriesPresets.find((item) => item.id === event.target.value);
                  if (preset !== undefined)
                    update(presetForm(preset, t(`series.presets.${preset.id}`)));
                }}
              >
                <option value="">—</option>
                {SeriesPresets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {t(`series.presets.${preset.id}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              {t(CommonKey.seriesName)}{' '}
              <input
                required
                value={form.name}
                maxLength={SeriesLimit.maxNameLength}
                placeholder={t(CommonKey.seriesNamePlaceholder)}
                onChange={(event) => update({ name: event.target.value })}
              />
            </label>
            <label>
              {t(CommonKey.seriesCountry)}{' '}
              <select
                value={form.country}
                onChange={(event) => update({ country: event.target.value })}
              >
                <option value="">—</option>
                {countries.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name}
                  </option>
                ))}
              </select>
            </label>
            <AircraftClassSelect
              value={form.aircraftClass}
              onChange={(id) => update({ aircraftClass: id })}
            />
            <label title={t(CommonKey.seriesBaseHint)}>
              {t(CommonKey.seriesBase)}{' '}
              <input
                className="ident"
                value={form.base}
                placeholder="PAMR"
                onChange={(event) => update({ base: event.target.value })}
              />
            </label>
            <label title={t(CommonKey.seriesBaseHint)}>
              {t(CommonKey.seriesRadius)}{' '}
              <input
                type="number"
                min={1}
                max={SeriesLimit.maxRadiusNm}
                value={form.radiusNm}
                onChange={(event) => update({ radiusNm: event.target.value })}
              />
            </label>
            <label className="wide" title={t(CommonKey.seriesDeparturesHint)}>
              {t(CommonKey.seriesDepartures)}{' '}
              <input
                value={form.departures}
                placeholder="UKLL UKLI"
                onChange={(event) => update({ departures: event.target.value })}
              />
            </label>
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
                <option value={RouteTopology.hubAndSpoke}>
                  {t(CommonKey.generatorTopologyHub)}
                </option>
              </select>
            </label>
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
              <label title={t(CommonKey.generatorSpokeStopsHint)}>
                {t(CommonKey.generatorSpokeStops)}{' '}
                <input
                  type="number"
                  min={1}
                  max={GeneratorLimit.maxSpokeStops}
                  value={form.spokeStops}
                  onChange={(event) => update({ spokeStops: Number(event.target.value) })}
                />
              </label>
            )}
            <label>
              {t(CommonKey.seriesSurface)}{' '}
              <select
                value={form.surface}
                onChange={(event) => update({ surface: event.target.value as StopSurface | '' })}
              >
                <option value="">{t(CommonKey.seriesSurfaceAny)}</option>
                {Object.values(StopSurface).map((surface) => (
                  <option key={surface} value={surface}>
                    {t(SurfaceKeys[surface])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t(CommonKey.seriesCount)}{' '}
              <input
                type="number"
                min={SeriesLimit.minTours}
                max={SeriesLimit.maxTours}
                value={form.count}
                onChange={(event) => update({ count: Number(event.target.value) })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.distinctStops}
                onChange={(event) => update({ distinctStops: event.target.checked })}
              />{' '}
              {t(CommonKey.seriesDistinct)}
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
                checked={form.sceneryOnly}
                onChange={(event) => update({ sceneryOnly: event.target.checked })}
              />{' '}
              {t(CommonKey.grandOnlyScenery)}
            </label>
            <FolderScenerySelect
              value={form.folderScenery}
              onChange={(folderScenery) => update({ folderScenery })}
            />
            <label className="check" title={customsHint(t, i18n.language)}>
              <input
                type="checkbox"
                checked={form.clearCustoms}
                onChange={(event) => update({ clearCustoms: event.target.checked })}
              />{' '}
              {t(CommonKey.generatorClearCustoms)}
            </label>
            <p className="wide">
              <button type="submit" disabled={busy}>
                {t(CommonKey.seriesPreview)}
              </button>
            </p>
          </form>

          {preview !== undefined && (
            <SeriesEntries
              key={preview.template.seed}
              entries={preview.entries}
              busy={busy}
              onShow={onShow}
              onSave={(indexes) =>
                void run(async () => {
                  const view = await api.createSeries(
                    preview.template,
                    preview.entries.length,
                    indexes,
                  );
                  setPreview(undefined);
                  setForm(EmptyForm);
                  open(view);
                  onToursChanged();
                  changed(view.series.id);
                  await reload();
                })
              }
            />
          )}
        </details>
      )}
      {busy && <p className="muted">{t(CommonKey.seriesWorking)}</p>}
      {error !== undefined && <p className="error">{error}</p>}
    </Wrapper>
  );
}

/** Its own card in the Series section; a plain block inside a grand tour. */
function Wrapper({
  embedded,
  children,
}: {
  readonly embedded: boolean;
  readonly children: ReactNode;
}) {
  return embedded ? (
    <div className="series-embedded">{children}</div>
  ) : (
    <section className="card series">{children}</section>
  );
}

/** Generated tours for review: tick the ones to keep, see each on the map. */
function SeriesEntries({
  entries,
  busy,
  onShow,
  onSave,
}: {
  readonly entries: readonly SeriesEntry[];
  readonly busy: boolean;
  readonly onShow: (route: DrawnRoute | undefined) => void;
  readonly onSave: (indexes: readonly number[]) => void;
}) {
  const { t, i18n } = useTranslation();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(() => new Set(withRoute(entries)));
  const toggle = (index: number, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  return (
    <div className="series-preview">
      <p>
        <button
          type="button"
          className="link"
          onClick={() => setChosen(new Set(withRoute(entries)))}
        >
          {t(CommonKey.seriesSelectAll)}
        </button>{' '}
        <button type="button" className="link" onClick={() => setChosen(new Set())}>
          {t(CommonKey.seriesSelectNone)}
        </button>
      </p>
      <ul className="series-entries">
        {entries.map((entry) => {
          const candidate = entry.candidate;
          return (
            <li key={entry.index}>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={candidate === null}
                  checked={chosen.has(entry.index)}
                  onChange={(event) => toggle(entry.index, event.target.checked)}
                />{' '}
                <strong>{t(CommonKey.seriesTour, { number: entry.index + 1 })}</strong>
              </label>{' '}
              {candidate === null ? (
                <span className="muted">{t(CommonKey.seriesNoRoute)}</span>
              ) : (
                <>
                  <span>{candidate.airports.map((airport) => airport.ident).join(' → ')}</span>{' '}
                  <span className="muted small">
                    {Math.round(candidate.totalNm).toLocaleString(i18n.language)} NM
                  </span>{' '}
                  <button type="button" className="link" onClick={() => onShow(candidate)}>
                    {t(CommonKey.seriesShowTour)}
                  </button>
                  <InstallFirst idents={candidate.airports.map((airport) => airport.ident)} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      {entries.some((entry) => entry.candidate === null) && (
        <p className="muted small">{t(CommonKey.seriesNoRouteHint)}</p>
      )}
      <button
        type="button"
        className="primary"
        disabled={busy || chosen.size === 0}
        onClick={() => onSave([...chosen].sort((a, b) => a - b))}
      >
        {t(CommonKey.seriesSave, { count: chosen.size })}
      </button>
    </div>
  );
}
