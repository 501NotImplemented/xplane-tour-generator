/**
 * The tour library (M5): the saved tours with search and favorites, import
 * of `.xtour` packages, and the open tour with its editor: details, the
 * departure time, the stops (move, remove, replace, add), legs with
 * alternates, warnings, FMS export, the package download, copy and delete.
 * The open tour is drawn on the map of the Airports card.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoaderCircle } from 'lucide-react';
import {
  CommonKey,
  FlightRules,
  LegOutcome,
  TourEditKind,
  TourType,
  TourLimit,
  editableIdents,
  isLoopType,
  legSpokes,
  legResults,
  openLegs,
  type LegProgress,
  type RecorderStatus,
  EventTiming,
  eventTiming,
  ivaoFlightPlan,
  ivaoFlightPlanLink,
  type Tour,
  type TourEdit,
  type TourOrigin,
  type TourPicture,
  type TourSummary,
  type GeoBox,
  shownDescription,
} from '@xtour/core';
import {
  api,
  coverUrl,
  type ImportWarning,
  type TourListing,
  type ToursForAircraft,
} from './api-client';
import { ImportAccept, PickedKind, pickedKind } from './package-kind';
import { MenuButton } from './MenuButton';
import { BusyLabel } from './BusyLabel';
import { useToast } from './Toast';
import { useMyAircraft } from './useMyAircraft';
import type { Note } from './toast-note';
import { AirportPicker } from './AirportPicker';
import { CoverEditor, CoverView } from './CoverEditor';
import { useConfirm } from './ConfirmDialog';
import { errorText } from './error-text';
import { openExternal } from './external-links';
import { FlyLegDialog, type FlyLegTarget } from './FlyLegDialog';
import { legResultText } from './flight-view';
import { AircraftClassKeys, legWarnings, routeStops } from './generator-form';
import {
  arrangeTours,
  countryNamer,
  DefaultTourListView,
  filterTours,
  tourInView,
  foldedGroups,
  groupsOf,
  isFiltered,
  NoTourFilter,
  readSavedFilter,
  readSavedView,
  shortRoute,
  tourNeighbours,
  toursInProgress,
  type TourGroup,
  type TourListView,
  type TourNeighbours,
  type TourListFilter,
} from './tour-list-view';
import { ContinentKeys, TourFilters } from './TourFilters';
import { ContinueBlock, ListOrderBar, TourGroupView } from './TourListParts';
import { WarningList } from './WarningList';
import { InstallFirst } from './InstallFirst';
import { withMissing } from './scenery-folders-view';
import type { DrawnRoute } from './map/route-layers';
import type { SightWaypointAction } from './LegSights';
import { LegTable } from './LegTable';
import { isSightWaypoint, toggledWaypoints } from './sight-waypoint';
import { AircraftClassSelect } from './AircraftClassSelect';
import { LnmAircraft } from './LnmAircraft';
import { TourPageTabs, tourPagePanelId } from './TourPageTabs';
import { TourAwardLine } from './TourAwards';
import { TourWeather } from './CandidateWeather';
import { EditPart, SaveState, TourPage } from './tour-page';
import { AutosaveDelayMs, EditPartLabels } from './tour-page.constants';
import { ViewTabs } from './ViewTabs';
import { LegIfrRoute } from './LegIfrRoute';
import { LittleNavmapImport } from './LittleNavmapImport';
import { PlanFolderImport } from './PlanFolderImport';
import { RuleList } from './RuleList';
import { LegBriefingEditor, TourBriefingEditor } from './BriefingEditor';
import { SceneryEditor, SceneryList } from './TourScenery';
import { PublishPanel, TestFlightResults, TourCheck } from './TourCheck';
import { Markdown } from './MarkdownText';
import { briefingTextIn, briefingTitles, legBriefingIn, titleIn } from './briefing-view';
import { LegRulesEditor, TourRulesEditor } from './RulesEditor';
import { legCustoms, legRuleLines, tourRuleLines } from './rule-text';
import { tourDescription } from './route-description';
import {
  addOnMapEdit,
  describedTour,
  drawnTour,
  importText,
  importWarningText,
  removeOnMapEdit,
  statusText,
  changedDetails,
  syncedDetails,
  tourDetails,
  type TourDetails,
  topologyOf,
  tourIdents,
  xplaneCheckMessage,
  bookletFileName,
} from './tour-view';

type Message = Note;

/** A leg briefing's # heading: under the leg rows' h4. */
const LegBriefingHeading = 5;

/** Wait this long after typing before searching. */
const SearchDelayMs = 200;

export function ToursCard({
  openId,
  onOpen,
  onShow,
  revision,
  simulatorConnected = false,
  canStartFlights = false,
  activeTourId = null,
  activeTestFly = false,
  onRecorder,
  locales = [],
  onGrandImported,
  mapView,
}: {
  /** The part of the world the map shows: "only tours in view" keeps those. */
  mapView?: GeoBox | undefined;
  /** A grand tour package was imported: it opens in Grand tours. */
  onGrandImported?: (id: string) => void;
  /** The tour to open (a saved candidate, for example). */
  openId: string | undefined;
  onOpen: (id: string | undefined) => void;
  /** Draws the open tour on the map, or clears it. */
  onShow: (route: DrawnRoute | undefined) => void;
  /** Changes when tours were saved elsewhere: the list is read again. */
  revision: number;
  /** X-Plane is connected: the simulator actions are offered. */
  simulatorConnected?: boolean;
  /** X-Plane 12.4+ is connected: "Fly this leg" is offered (M8). */
  canStartFlights?: boolean;
  /** The tour being flown (M7). */
  activeTourId?: string | null;
  /** The active tour is flown as the author's test. */
  activeTestFly?: boolean;
  onRecorder?: (status: RecorderStatus) => void;
  /** Installed UI languages: briefings are offered in them. */
  locales?: readonly string[];
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [inViewOnly, setInViewOnly] = useState(false);
  const [myAircraft] = useMyAircraft();
  // A profile as My aircraft: the tours whose runways it can use, asked of the server.
  const [fit, setFit] = useState<ToursForAircraft>();
  const [fitOnly, setFitOnly] = useState(false);
  const [filter, setFilterState] = useState<TourListFilter>(loadFilter);
  const [view, setViewState] = useState<TourListView>(loadView);
  const [toggled, setToggledState] = useState<ReadonlySet<string>>(loadToggled);
  const setFilter = (next: TourListFilter) => {
    setFilterState(next);
    saveListChoice(FilterStorageKey, next);
  };
  const setView = (next: TourListView) => {
    setViewState(next);
    saveListChoice(ViewStorageKey, next);
  };
  const setToggled = (next: ReadonlySet<string>) => {
    setToggledState(next);
    saveListChoice(ToggledStorageKey, [...next]);
  };
  const [listing, setListing] = useState<TourListing>();
  const [tour, setTour] = useState<Tour>();
  const setMessage = useToast();
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        api
          .listTours(query, favoritesOnly)
          .then(setListing, (failure: unknown) =>
            setMessage({ text: errorText(failure, t), error: true }),
          );
      },
      query === '' ? 0 : SearchDelayMs,
    );
    return () => clearTimeout(timer);
  }, [query, favoritesOnly, revision, changes]);

  // The open tour on the map, with its route editable from the airport popup.
  const editOnMapRef = useRef<(tour: Tour, edit: TourEdit) => void>(undefined);
  const onMap = useCallback(
    (next: Tour): DrawnRoute => ({
      ...drawnTour(next),
      key: next.id,
      edit: {
        canRemove: (ident) => removeOnMapEdit(next, ident) !== undefined,
        add: (airport) => editOnMapRef.current?.(next, addOnMapEdit(next, airport)),
        remove: (ident) => {
          const edit = removeOnMapEdit(next, ident);
          if (edit !== undefined) editOnMapRef.current?.(next, edit);
        },
      },
    }),
    [],
  );

  useEffect(() => {
    if (openId === undefined) {
      setTour(undefined);
      return;
    }
    api.tour(openId).then(
      (opened) => {
        setTour(opened);
        onShow(onMap(opened));
      },
      (failure: unknown) => setMessage({ text: errorText(failure, t), error: true }),
    );
    // `revision` also changes when a flight updated a tour's progress.
  }, [openId, onShow, onMap, revision]);

  const changed = useCallback(
    (next: Tour) => {
      setTour(next);
      onShow(onMap(next));
      setChanges((count) => count + 1);
    },
    [onShow, onMap],
  );
  editOnMapRef.current = (target, edit) => {
    api.editTour(target.id, [edit]).then(
      ({ tour: next, droppedResults }) => {
        changed(next);
        if (droppedResults > 0) {
          setMessage({ text: t(CommonKey.toursResultsDropped, { count: droppedResults }) });
        }
      },
      (failure: unknown) => setMessage({ text: errorText(failure, t), error: true }),
    );
  };

  // The open tour takes the place of the list; back, the list is where it was.
  const sectionRef = useRef<HTMLElement>(null);
  const listScroll = useRef<number | undefined>(undefined);
  const scroller = (): Element | null => scrollParent(sectionRef.current);
  // The tour looked at last stays marked in the list on the way back.
  const [lastOpened, setLastOpened] = useState<string>();
  useEffect(() => {
    if (tour !== undefined) setLastOpened(tour.id);
  }, [tour]);
  const openFromList = (id: string): void => {
    listScroll.current ??= scroller()?.scrollTop;
    onOpen(id);
  };
  const close = (): void => {
    // Back to the list: the groups of the tour just looked at are unfolded,
    // so it is in view even when Next led into a folded group.
    const around = openId === undefined ? [] : groupsOf(groups, openId);
    const closed = around.filter((id) => folded.has(id));
    if (closed.length > 0) setToggled(toggledOver(toggled, closed));
    onOpen(undefined);
    onShow(undefined);
  };
  useLayoutEffect(() => {
    const panel = scroller();
    if (panel === null) return;
    if (openId !== undefined) {
      // A new tour starts at its top, not where the last one was scrolled.
      const section = sectionRef.current;
      if (section !== null) panel.scrollTop = Math.max(0, section.offsetTop - panel.clientTop);
    } else if (listScroll.current !== undefined) {
      panel.scrollTop = listScroll.current;
      listScroll.current = undefined;
    }
  }, [openId]);

  const [pickedPlans, setPickedPlans] = useState<{ readonly files: readonly File[] }>();

  /**
   * The one Import: grand tour packages go to Grand tours, tour packages
   * are added, flight plans are put in order for one tour.
   */
  const importFiles = async (files: readonly File[]): Promise<void> => {
    const plans: File[] = [];
    for (const file of files) {
      const kind = await pickedKind(file);
      if (kind === PickedKind.plan) plans.push(file);
      else if (kind === PickedKind.tour) await importFile(file);
      else if (kind === PickedKind.grandTour) await importGrand(file);
      else setMessage({ text: t(CommonKey.toursImportAnyHint), error: true });
    }
    if (plans.length > 0) setPickedPlans({ files: plans });
  };

  const importGrand = async (file: File): Promise<void> => {
    try {
      const result = await api.importGrandTour(file);
      setMessage({
        text: t(
          result.action === 'copied' ? CommonKey.grandImportCopied : CommonKey.grandImported,
          { name: result.view.grandTour.name, count: result.stages.length },
        ),
      });
      setChanges((count) => count + 1);
      onGrandImported?.(result.view.grandTour.id);
    } catch (failure) {
      setMessage({ text: errorText(failure, t), error: true });
    }
  };

  const importFile = async (file: File): Promise<void> => {
    try {
      const result = await api.importPackage(file);
      setMessage({
        text: importText(result, t),
        details: result.warnings.map((warning: ImportWarning) => importWarningText(warning, t)),
      });
      setChanges((count) => count + 1);
      onOpen(result.tour.id);
    } catch (failure) {
      setMessage({ text: errorText(failure, t), error: true });
    }
  };

  // Pictures of tours not looked for yet (new, generated, imported): one at
  // a time, once per tour, then the list is read again.
  const pictureLookups = useRef(new Set<string>());
  useEffect(() => {
    const missing = (listing?.tours ?? []).filter(
      (summary) => summary.picture === undefined && !pictureLookups.current.has(summary.id),
    );
    if (missing.length === 0) return;
    for (const summary of missing) pictureLookups.current.add(summary.id);
    void (async () => {
      let found = false;
      for (const summary of missing) {
        try {
          const updated = await api.findTourPicture(summary.id);
          found ||= updated.picture !== undefined;
          setTour((current) => (current?.id === updated.id ? updated : current));
        } catch {
          // Offline or Commons unreachable: the tour stays without a picture.
        }
      }
      if (found) setChanges((count) => count + 1);
    })();
  }, [listing]);

  useEffect(() => {
    const profileId = myAircraft.profileId;
    if (profileId === null) {
      setFit(undefined);
      return;
    }
    let current = true;
    api.toursForAircraft(profileId).then(
      (next) => {
        if (current) setFit(next);
      },
      () => {
        if (current) setFit(undefined);
      },
    );
    return () => {
      current = false;
    };
  }, [myAircraft.profileId, listing]);
  const unfit = useMemo(
    () => new Map((fit?.unfit ?? []).map((entry) => [entry.tourId, entry.airports])),
    [fit],
  );
  const byProfile = fit !== undefined;

  const language = i18n.language;
  const countryName = useMemo(() => countryNamer(language), [language]);
  // Each tour by its name in the UI language, where the author gave one.
  const all = useMemo(
    () =>
      (listing?.tours ?? []).map((summary) => ({
        ...summary,
        name: titleIn(summary.titles, summary.name, language),
      })),
    [listing, language],
  );
  const filtered = useMemo(
    () =>
      filterTours(all, filter).filter(
        (summary) =>
          (!inViewOnly || mapView === undefined || tourInView(summary, mapView)) &&
          (!byProfile || !fitOnly || !unfit.has(summary.id)),
      ),
    [all, filter, inViewOnly, mapView, byProfile, fitOnly, unfit],
  );
  const forMyAircraft = byProfile ? fitOnly : filter.aircraftClass === myAircraft.aircraftClass;
  const groups = useMemo(
    () =>
      arrangeTours(
        filtered,
        view,
        {
          continent: (continent) => t(ContinentKeys[continent]),
          country: countryName,
          noCountry: t(CommonKey.toursNoCountry),
          type: (type) => t(TourTypeKeys[type]),
          aircraft: (classId) => t(AircraftClassKeys[classId]),
        },
        language,
      ),
    [filtered, view, countryName, language, t],
  );
  const shown = filtered.length;
  const groupIds = useMemo(() => allGroupIds(groups), [groups]);
  const folded = useMemo(() => foldedGroups(groups, toggled), [groups, toggled]);
  const problems = listing?.problems ?? [];
  // Hidden as soon as a tour is asked for, not once it has loaded: no flash of the list.
  const listShown = openId === undefined;
  return (
    <section className="card tours" ref={sectionRef}>
      <h2>{t(CommonKey.toursTitle)}</h2>
      {listShown && (
        <div className="tours-toolbar">
          <input
            type="search"
            placeholder={t(CommonKey.toursSearch)}
            aria-label={t(CommonKey.toursSearch)}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />{' '}
          <label>
            <input
              type="checkbox"
              checked={favoritesOnly}
              onChange={(event) => setFavoritesOnly(event.target.checked)}
            />{' '}
            {t(CommonKey.toursFavoritesOnly)}
          </label>{' '}
          <label
            title={
              byProfile
                ? t(CommonKey.toursForMyProfileHint, { name: fit.profile })
                : t(CommonKey.toursForMyAircraftHint)
            }
          >
            <input
              type="checkbox"
              checked={forMyAircraft}
              onChange={(event) =>
                byProfile
                  ? setFitOnly(event.target.checked)
                  : setFilter({
                      ...filter,
                      aircraftClass: event.target.checked ? myAircraft.aircraftClass : '',
                    })
              }
            />{' '}
            {t(CommonKey.toursForMyAircraft, {
              name: byProfile ? fit.profile : t(AircraftClassKeys[myAircraft.aircraftClass]),
            })}
          </label>{' '}
          <label>
            <input
              type="checkbox"
              checked={inViewOnly}
              onChange={(event) => setInViewOnly(event.target.checked)}
            />{' '}
            {t(CommonKey.toursInViewOnly)}
          </label>{' '}
          <label className="file-button" title={t(CommonKey.toursImportAnyHint)}>
            {t(CommonKey.toursImportAny)}
            <input
              type="file"
              accept={ImportAccept}
              multiple
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                if (files.length > 0) void importFiles(files);
              }}
            />
          </label>{' '}
          <LittleNavmapImport
            picked={pickedPlans}
            onImported={(imported, warnings) => {
              setMessage({
                text: t(CommonKey.lnmImported, { name: imported.name }),
                details: warnings.map((warning) => importWarningText(warning, t)),
              });
              setChanges((count) => count + 1);
              onOpen(imported.id);
            }}
            onError={(text) => setMessage({ text, error: true })}
          />{' '}
          <PlanFolderImport
            onImported={(imported, warnings, count) => {
              setMessage({
                text: t(CommonKey.planFolderImported, { name: imported.name, count }),
                details: warnings.map((warning) => importWarningText(warning, t)),
              });
              setChanges((changes) => changes + 1);
              onOpen(imported.id);
            }}
            onError={(text) => setMessage({ text, error: true })}
          />
        </div>
      )}
      {listShown && (
        <TourFilters
          tours={all}
          filter={filter}
          onFilter={setFilter}
          typeKeys={TourTypeKeys}
          countryName={countryName}
        />
      )}
      {!listShown && tour !== undefined && (
        <TourNavigation
          neighbours={tourNeighbours(groups, tour.id)}
          onBack={close}
          onOpen={(id) => onOpen(id)}
        />
      )}
      {problems.length > 0 && (
        <p className="error">
          {t(CommonKey.toursProblems, {
            count: problems.length,
            files: problems.map((problem) => problem.file).join(', '),
          })}
        </p>
      )}
      {!listShown && tour && (
        <TourEditor
          key={tour.id}
          tour={tour}
          onChanged={changed}
          onMessage={setMessage}
          onOpen={onOpen}
          simulatorConnected={simulatorConnected}
          canStartFlights={canStartFlights}
          flying={activeTourId === tour.id}
          testFlying={activeTourId === tour.id && activeTestFly}
          onRecorder={onRecorder}
          locales={locales}
          onRemoved={() => {
            close();
            setChanges((count) => count + 1);
          }}
        />
      )}
      {listShown && listing === undefined && (
        <p className="world-tours-progress" role="status">
          <LoaderCircle aria-hidden="true" className="spin busy-ring" />
          {t(CommonKey.toursLoading)}
        </p>
      )}
      {listShown && listing && shown === 0 && (
        <p className="muted">
          {query === '' && !favoritesOnly && !isFiltered(filter)
            ? t(CommonKey.toursEmpty)
            : t(CommonKey.toursNoMatch)}
        </p>
      )}
      {listShown && listing && shown > 0 && (
        <>
          <ListOrderBar
            view={view}
            onView={setView}
            folded={groupIds.length === 0 ? undefined : groupIds.some((id) => folded.has(id))}
            onFoldAll={(fold) => setToggled(new Set(fold ? [] : groupIds))}
          />
          <ContinueBlock tours={toursInProgress(filtered)} onOpen={openFromList} />
        </>
      )}
      {listShown &&
        groups.map((group) => (
          <TourGroupView
            key={group.id}
            group={group}
            depth={0}
            folded={folded}
            onFold={(id) => {
              setToggled(toggledOver(toggled, [id]));
            }}
            row={(summary) => (
              <TourRow
                key={summary.id}
                summary={summary}
                countryName={countryName}
                unfitAirports={unfit.get(summary.id)}
                profile={fit?.profile}
                open={summary.id === lastOpened}
                onOpen={() => openFromList(summary.id)}
              />
            )}
          />
        ))}
    </section>
  );
}

const TourTypeKeys: Readonly<Record<TourType, CommonKey>> = {
  [TourType.pointToPoint]: CommonKey.generatorTopologyPointToPoint,
  [TourType.radialLoop]: CommonKey.generatorTopologyRadialLoop,
  [TourType.hubAndSpoke]: CommonKey.generatorTopologyHub,
  [TourType.ferry]: CommonKey.toursTypeFerry,
  [TourType.eventDestination]: CommonKey.toursTypeEvent,
  [TourType.free]: CommonKey.toursTypeFree,
};

const FilterStorageKey = 'xtour.tours.filter';
/** Before 0.3.0: one "sort" that also grouped. */
const OldSortStorageKey = 'xtour.tours.sort';
const ViewStorageKey = 'xtour.tours.view';
// v2: countries start folded too; what v1 kept meant the opposite for them.
const ToggledStorageKey = 'xtour.tours.toggled.v2';

/** The groups changed by the pilot, with these flipped once more. */
function toggledOver(toggled: ReadonlySet<string>, ids: readonly string[]): Set<string> {
  const next = new Set(toggled);
  for (const id of ids) {
    if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}

function allGroupIds(groups: readonly TourGroup[]): string[] {
  return groups.flatMap((group) =>
    group.heading === null ? allGroupIds(group.groups) : [group.id, ...allGroupIds(group.groups)],
  );
}

function saveListChoice(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the choice lasts until the page reloads.
  }
}

function loadFilter(): TourListFilter {
  try {
    return readSavedFilter(JSON.parse(localStorage.getItem(FilterStorageKey) ?? 'null'));
  } catch {
    return NoTourFilter;
  }
}

function loadView(): TourListView {
  try {
    const saved = localStorage.getItem(ViewStorageKey) ?? localStorage.getItem(OldSortStorageKey);
    return readSavedView(JSON.parse(saved ?? 'null'));
  } catch {
    return DefaultTourListView;
  }
}

function loadToggled(): ReadonlySet<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(ToggledStorageKey) ?? '[]') as unknown;
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function TourRow({
  summary,
  countryName,
  unfitAirports,
  profile,
  open,
  onOpen,
}: {
  summary: TourSummary;
  countryName: (code: string) => string;
  /** Airports whose runways My aircraft (a profile) cannot use. */
  unfitAirports: readonly string[] | undefined;
  profile: string | undefined;
  open: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const route = shortRoute(summary.route);
  return (
    <li className={open ? 'selected tour-row' : 'tour-row'}>
      {summary.cover ? (
        <img className="tour-thumb" src={coverUrl(summary.id, summary.cover.version)} alt="" />
      ) : (
        summary.picture && (
          <img
            className="tour-thumb"
            src={summary.picture.imageUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        )
      )}
      <button type="button" className="link" onClick={onOpen}>
        {summary.favorite && '★ '}
        {summary.name}
      </button>
      {summary.reviewed === false && (
        <span className="chip not-reviewed" title={t(CommonKey.toursNotReviewedHint)}>
          {t(CommonKey.toursNotReviewed)}
        </span>
      )}
      {unfitAirports !== undefined && profile !== undefined && (
        <span
          className="chip runway-unfit"
          title={t(CommonKey.toursRunwayUnfitHint, {
            name: profile,
            airports: unfitAirports.join(', '),
          })}
        >
          {t(CommonKey.toursRunwayUnfit, { count: unfitAirports.length })}
        </span>
      )}
      {/* Route and figures on their own lines: no separator starts a wrapped line. */}
      <span className="tour-row-route">
        <code className="tour-route-idents" title={summary.route.join(' ')}>
          {route.idents.join(' ')}
        </code>
        {route.hidden > 0 && (
          <span className="muted" title={summary.route.join(' ')}>
            {' '}
            {t(CommonKey.toursRouteHidden, { count: route.hidden })}
          </span>
        )}
      </span>
      <span className="muted tour-row-facts">
        {t(CommonKey.generatorSummary, {
          count: summary.legs,
          distance: Math.round(summary.totalNm),
        })}
        {' · '}
        {t(TourTypeKeys[summary.type])}
        {' · '}
        {t(AircraftClassKeys[summary.aircraftClass])}
        {summary.countries.length > 0 && ` · ${summary.countries.map(countryName).join(', ')}`}
        {' · '}
        {statusText(summary.status, t)}
        {summary.tags.length > 0 && ` · ${summary.tags.join(', ')}`}
      </span>
    </li>
  );
}

function TourEditor({
  tour,
  onChanged,
  onMessage,
  onOpen,
  onRemoved,
  simulatorConnected,
  canStartFlights,
  flying,
  testFlying,
  onRecorder,
  locales,
}: {
  tour: Tour;
  onChanged: (tour: Tour) => void;
  onMessage: (message: Message | undefined) => void;
  onOpen: (id: string) => void;
  onRemoved: () => void;
  simulatorConnected: boolean;
  canStartFlights: boolean;
  flying: boolean;
  /** Flown as the author's test: results apart from the progress. */
  testFlying: boolean;
  onRecorder: ((status: RecorderStatus) => void) | undefined;
  locales: readonly string[];
}) {
  const { t, i18n } = useTranslation();
  const confirm = useConfirm();
  const results = new Map(legResults(tour).map((entry) => [entry.index, entry]));
  const hasIfr = tour.legs.some((leg) => leg.ifr !== undefined);
  // The action under way: its button shows a turning ring.
  const [pending, setPending] = useState<string>();
  const busy = pending !== undefined;
  const [flyTarget, setFlyTarget] = useState<FlyLegTarget>();
  // What the pilot typed, and the tour's values it started from: only
  // the fields that differ are saved, and the others follow the tour.
  const [form, setForm] = useState(() => ({ typed: tourDetails(tour), base: tourDetails(tour) }));
  const { name, description, authorName, tags, plannedAt } = form.typed;
  const typeDetail =
    (field: keyof TourDetails) =>
    (value: string): void =>
      setForm((current) => ({ ...current, typed: { ...current.typed, [field]: value } }));
  useEffect(() => {
    // The tour changed: saved here, or elsewhere (shipped texts, the MCP server).
    const next = tourDetails(tour);
    setForm((current) => ({ typed: syncedDetails(current.typed, current.base, next), base: next }));
  }, [tour]);
  const [saveError, setSaveError] = useState<string>();
  const [ident, setIdent] = useState('');
  const [addAt, setAddAt] = useState(-1);
  const [page, setPage] = useState<TourPage>(TourPage.info);
  const [part, setPart] = useState<EditPart>(EditPart.route);
  const [saveState, setSaveState] = useState<SaveState>();

  const editable = editableIdents(tour);
  const loop = isLoopType(tour.type);
  const names = routeStops({ airports: tour.stops });

  const run = async (work: () => Promise<void>, action = 'edit'): Promise<void> => {
    setPending(action);
    onMessage(undefined);
    try {
      await work();
    } catch (failure) {
      onMessage({ text: errorText(failure, t), error: true });
    } finally {
      setPending(undefined);
    }
  };

  const edit = (edits: TourEdit[]): Promise<void> =>
    run(async () => {
      const { tour: next, droppedResults } = await api.editTour(tour.id, edits);
      onChanged(next);
      if (droppedResults > 0) {
        onMessage({ text: t(CommonKey.toursResultsDropped, { count: droppedResults }) });
      }
    });

  // A sight of an opened leg made one of its mandatory waypoints, or taken off again.
  const sightWaypointFor = (index: number): SightWaypointAction | undefined => {
    const leg = tour.legs[index];
    const departure = tour.stops.find((stop) => stop.ident === leg?.from);
    if (leg === undefined || departure === undefined) return undefined;
    return {
      busy,
      isWaypoint: (sight) => isSightWaypoint(leg.waypoints, sight),
      toggle: (sight) =>
        void run(async () => {
          const waypoints = toggledWaypoints(leg.waypoints, sight, departure);
          onChanged(await api.updateTour(tour.id, { legs: [{ index, waypoints }] }));
        }),
    };
  };

  // Saved on its own: the other buttons stay usable and no message is
  // cleared. A failed save says so by the field, with a way to try again.
  const saveDetails = async (): Promise<void> => {
    const change = changedDetails(form.typed, form.base);
    if (change === undefined || name.trim() === '') return;
    setSaveState(SaveState.saving);
    setSaveError(undefined);
    try {
      onChanged(await api.updateTour(tour.id, change));
      setSaveState(SaveState.saved);
    } catch (failure) {
      setSaveState(SaveState.failed);
      setSaveError(errorText(failure, t));
    }
  };

  // The details are saved a moment after the pilot stops typing.
  const detailsChanged = changedDetails(form.typed, form.base) !== undefined;
  useEffect(() => {
    if (!detailsChanged || name.trim() === '') return;
    const timer = setTimeout(() => void saveDetails(), AutosaveDelayMs);
    return () => clearTimeout(timer);
    // Only what the pilot typed starts a save; saveDetails is new on every render.
  }, [form.typed, detailsChanged]);

  // A tour begun: the button picks it up at the first leg not flown.
  const remaining = openLegs(tour);
  const nextLeg =
    results.size > 0 && remaining.length > 0 && remaining.length < tour.legs.length
      ? remaining[0]
      : undefined;
  const newIdent = ident.trim().toUpperCase();
  const briefing = briefingTextIn(tour.briefings, i18n.language);
  return (
    <div className="tour-editor">
      <div className="tour-header">
        <h3>
          <button
            type="button"
            className="favorite-toggle"
            disabled={busy}
            aria-pressed={tour.favorite}
            title={t(CommonKey.toursFavorite)}
            aria-label={t(CommonKey.toursFavorite)}
            onClick={() =>
              void run(async () =>
                onChanged(await api.updateTour(tour.id, { favorite: !tour.favorite })),
              )
            }
          >
            {tour.favorite ? '★' : '☆'}
          </button>{' '}
          {titleIn(briefingTitles(tour.briefings), tour.name, i18n.language)}{' '}
          <span className="muted">
            {t(CommonKey.toursVersion, { version: tour.version })}
            {tour.generation?.edited === true && ` · ${t(CommonKey.toursEdited)}`}
          </span>
        </h3>
        <div className={flying ? 'tour-header-actions flying' : 'tour-header-actions'}>
          {flying && <span>{t(testFlying ? CommonKey.testFlyFlying : CommonKey.toursFlying)}</span>}
          <button
            type="button"
            className={flying ? undefined : 'primary'}
            disabled={busy}
            onClick={() =>
              void run(async () => {
                onRecorder?.(await api.setActiveTour(flying ? null : tour.id));
                if (!flying) onChanged(await api.tour(tour.id));
              }, 'fly')
            }
          >
            <BusyLabel busy={pending === 'fly'}>
              {flying
                ? t(testFlying ? CommonKey.testFlyStop : CommonKey.toursStopFlying)
                : nextLeg === undefined
                  ? t(CommonKey.toursFly)
                  : t(CommonKey.toursContinueAt, { number: nextLeg + 1 })}
            </BusyLabel>
          </button>
          <MenuButton
            label={t(CommonKey.toursExportMenu)}
            disabled={busy}
            busy={pending === 'export'}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await api.exportFms(tour.id);
                  onMessage({
                    text: withMissing(
                      t(CommonKey.toursExportedFms, {
                        count: result.files.length,
                        folder: result.folder,
                      }),
                      result.notInXPlane,
                      t,
                    ),
                    keep: true,
                  });
                }, 'export')
              }
            >
              {t(CommonKey.toursExportFms)}
            </button>{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await api.exportLnmpln(tour.id);
                  onMessage({
                    text: withMissing(
                      t(CommonKey.lnmExported, {
                        count: result.files.length,
                        folder: result.folder,
                      }),
                      result.notInXPlane,
                      t,
                    ),
                    keep: true,
                  });
                }, 'export')
              }
            >
              {t(CommonKey.lnmExport)}
            </button>{' '}
            <a href={api.packageUrl(tour.id)} download>
              {t(CommonKey.toursDownloadPackage)}
            </a>{' '}
            <a href={api.bookletUrl(tour.id, i18n.language)} target="_blank" rel="noreferrer">
              {t(CommonKey.toursBooklet)}
            </a>{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  onMessage({ text: t(CommonKey.toursBookletPrinting) });
                  const pdf = await api.bookletPdf(tour.id, i18n.language);
                  const file = bookletFileName(tour.name);
                  saveBlob(pdf, file);
                  onMessage({ text: t(CommonKey.toursBookletSaved, { file }), keep: true });
                }, 'export')
              }
            >
              {t(CommonKey.toursBookletPdf)}
            </button>
          </MenuButton>
          <MenuButton label={t(CommonKey.toursMoreMenu)} disabled={busy} busy={pending === 'more'}>
            {!flying && (
              <button
                type="button"
                disabled={busy}
                title={t(CommonKey.testFlyHint)}
                onClick={() =>
                  void run(async () => {
                    onRecorder?.(await api.setActiveTour(tour.id, true));
                    onMessage({ text: t(CommonKey.testFlyStarted) });
                  }, 'more')
                }
              >
                {t(CommonKey.testFlyStart)}
              </button>
            )}
            {simulatorConnected && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await api.findAirportsInXPlane(tourIdents(tour));
                      onMessage(xplaneCheckMessage(result, t));
                    }, 'more')
                  }
                >
                  {t(CommonKey.toursCheckInXPlane)}
                </button>{' '}
              </>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  // Shows the copy and reads the list again (it has one more tour).
                  const copy = await api.copyTour(tour.id);
                  onChanged(copy);
                  onOpen(copy.id);
                }, 'more')
              }
            >
              {t(CommonKey.toursCopy)}
            </button>{' '}
            <button
              type="button"
              disabled={busy}
              title={t(CommonKey.toursReverseHint)}
              onClick={() =>
                void run(async () => {
                  const reversed = await api.reverseTour(
                    tour.id,
                    t(CommonKey.toursReverseName, { name: tour.name }),
                  );
                  onChanged(reversed);
                  onOpen(reversed.id);
                }, 'more')
              }
            >
              {t(CommonKey.toursReverse)}
            </button>
          </MenuButton>
        </div>
      </div>
      <TourPageTabs tourId={tour.id} page={page} onPage={setPage} />
      <div className="tour-page" role="tabpanel" id={tourPagePanelId(tour.id)}>
        {page === TourPage.info ? (
          <>
            {tour.cover ? (
              <CoverView tourId={tour.id} cover={tour.cover} />
            ) : (
              tour.picture && (
                <TourPictureView
                  picture={tour.picture}
                  onAnother={async () => {
                    try {
                      onChanged(await api.findTourPicture(tour.id, true));
                    } catch (failure) {
                      onMessage({ text: errorText(failure, t), error: true });
                    }
                  }}
                />
              )
            )}
            {tour.reviewed === false && (
              <p className="not-reviewed-banner">
                {t(CommonKey.toursNotReviewedHint)}{' '}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () =>
                      onChanged(await api.updateTour(tour.id, { reviewed: true })),
                    )
                  }
                >
                  {t(CommonKey.toursMarkReviewed)}
                </button>
              </p>
            )}
            {tour.description.trim() !== '' && (
              <p className="tour-description">{shownDescription(tour.description)}</p>
            )}
            {tour.origin && <TourOriginView origin={tour.origin} />}
            {tour.event !== null && <EventLine event={tour.event} plannedAt={tour.plannedAt} />}
            {briefing !== undefined && <Markdown text={briefing} />}
            <p>{tourDescription(describedTour(tour), topologyOf(tour), t)}</p>
            <p className="tour-aircraft-line">
              {t(CommonKey.toursAircraftClass, {
                name: t(AircraftClassKeys[tour.aircraft.classId]),
              })}
            </p>
            <LnmAircraft performance={tour.aircraft.performance} busy={busy} readOnly />
            <WarningList warnings={tour.warnings} folded />
            <InstallFirst idents={tour.stops.map((stop) => stop.ident)} />

            <TestFlightResults
              tour={tour}
              busy={busy}
              onClear={() =>
                run(async () => {
                  onChanged(await api.clearTestFlight(tour.id));
                })
              }
            />

            <TourAwardLine tour={tour} />
            <TourWeather tour={tour} />

            <h4>{t(CommonKey.toursLegs)}</h4>
            <LegTable
              legs={tour.legs}
              airports={tour.stops}
              visualRules={tour.aircraft.profile.visualRules}
              {...(tour.type === TourType.hubAndSpoke
                ? { spokes: legSpokes(tour.stops.map((stop) => stop.ident)) }
                : {})}
              notes={legWarnings(tour.warnings, tour.legs, t)}
              sightWaypoint={sightWaypointFor}
              saved
              rowClass={(index) => {
                const outcome = results.get(index)?.outcome;
                return outcome === undefined ? undefined : `leg-${outcome}`;
              }}
              details={(leg, index) => (
                <>
                  {leg.ifr !== undefined && <LegIfrRoute route={leg.ifr} />}
                  <RuleList
                    lines={legRuleLines(leg, i18n.language, legCustoms(tour, index))}
                    heading={<p className="rule-heading">{t(CommonKey.rulesLegTitle)}</p>}
                  />
                  {legBriefingIn(leg.booklet, i18n.language) !== undefined && (
                    <>
                      <p className="rule-heading">{t(CommonKey.briefingLegTitle)}</p>
                      <Markdown
                        text={legBriefingIn(leg.booklet, i18n.language) ?? ''}
                        headingBase={LegBriefingHeading}
                      />
                    </>
                  )}
                  <p className="leg-actions">
                    {results.has(index) && (
                      <strong className={`leg-result ${results.get(index)?.outcome ?? ''}`}>
                        {' '}
                        {legResultText(results.get(index) as LegProgress, t)}
                      </strong>
                    )}
                    {(results.get(index)?.outcome ?? LegOutcome.failed) === LegOutcome.failed && (
                      <>
                        {' '}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            const confirmed = await confirm({
                              message: t(CommonKey.toursMarkFlownConfirm, {
                                from: leg.from,
                                to: leg.to,
                              }),
                              action: t(CommonKey.toursMarkFlown),
                            });
                            if (!confirmed) return;
                            void run(async () =>
                              onChanged(await api.selfReportLeg(tour.id, index)),
                            );
                          }}
                        >
                          {t(CommonKey.toursMarkFlown)}
                        </button>
                      </>
                    )}
                    {simulatorConnected && (
                      <>
                        {' '}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const loaded = await api.loadLeg(tour.id, index);
                              onMessage({
                                text: withMissing(
                                  t(CommonKey.toursLegLoaded, { from: loaded.from, to: loaded.to }),
                                  loaded.notInXPlane,
                                  t,
                                ),
                              });
                            })
                          }
                        >
                          {t(CommonKey.toursLoadLeg)}
                        </button>
                      </>
                    )}{' '}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const opened = await api.openLegInLittleNavmap(tour.id, index);
                          onMessage({ text: t(CommonKey.lnmOpened, { file: opened.file }) });
                        })
                      }
                    >
                      {t(CommonKey.lnmOpenLeg)}
                    </button>
                    <IvaoLink tour={tour} index={index} />
                    {canStartFlights && (
                      <>
                        {' '}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setFlyTarget({ tourId: tour.id, index, leg })}
                        >
                          {t(CommonKey.flyLegButton)}
                        </button>
                      </>
                    )}
                  </p>
                </>
              )}
            />
            <details className="tour-rules">
              <summary>{t(CommonKey.rulesTitle)}</summary>
              <RuleList lines={tourRuleLines(tour.rules, i18n.language)} />
            </details>
            <SceneryList scenery={tour.scenery} />
          </>
        ) : (
          <>
            <div className="edit-parts">
              <ViewTabs
                views={Object.values(EditPart)}
                labels={EditPartLabels}
                view={part}
                onView={setPart}
                label={t(CommonKey.toursEditParts)}
                panelId={`edit-part-${tour.id}`}
              />
              {saveState === SaveState.failed ? (
                <span className="save-mark error" role="alert" title={saveError}>
                  {t(CommonKey.toursNotSaved)}{' '}
                  <button type="button" className="link" onClick={() => void saveDetails()}>
                    {t(CommonKey.toursRetrySave)}
                  </button>
                </span>
              ) : (
                saveState !== undefined && (
                  <span className="save-mark" role="status">
                    {t(
                      saveState === SaveState.saving
                        ? CommonKey.toursSaving
                        : CommonKey.toursAutosaved,
                    )}
                  </span>
                )
              )}
            </div>
            <div id={`edit-part-${tour.id}`} role="tabpanel">
              {part === EditPart.route && (
                <>
                  <h4>{t(CommonKey.toursSectionAircraft)}</h4>
                  <AircraftClassSelect
                    className="tour-aircraft"
                    value={tour.aircraft.classId}
                    onChange={(aircraftClass) =>
                      void run(async () =>
                        onChanged(await api.updateTour(tour.id, { aircraftClass })),
                      )
                    }
                  />
                  <LnmAircraft
                    performance={tour.aircraft.performance}
                    busy={busy}
                    onChange={(aircraftPerformance) =>
                      void run(async () =>
                        onChanged(await api.updateTour(tour.id, { aircraftPerformance })),
                      )
                    }
                  />
                  <WarningList warnings={tour.warnings} folded />
                  <InstallFirst idents={tour.stops.map((stop) => stop.ident)} />

                  <h4>{t(CommonKey.toursStops)}</h4>
                  <ol className="tour-stops" start={0}>
                    {editable.map((stopIdent, index) => (
                      <li key={`${index}-${stopIdent}`}>
                        <span className="stop-row">
                          <code>{stopIdent}</code>
                          <span className="route-name">{names[index]?.name}</span>
                          <span className="stop-buttons">
                            <button
                              type="button"
                              title={t(CommonKey.toursMoveUp)}
                              aria-label={t(CommonKey.toursMoveUp)}
                              disabled={busy || index === 0}
                              onClick={() =>
                                void edit([{ kind: TourEditKind.move, from: index, to: index - 1 }])
                              }
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              title={t(CommonKey.toursMoveDown)}
                              aria-label={t(CommonKey.toursMoveDown)}
                              disabled={busy || index === editable.length - 1}
                              onClick={() =>
                                void edit([{ kind: TourEditKind.move, from: index, to: index + 1 }])
                              }
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              className="remove"
                              title={t(CommonKey.toursRemove)}
                              aria-label={t(CommonKey.toursRemove)}
                              disabled={busy}
                              onClick={() => void edit([{ kind: TourEditKind.remove, index }])}
                            >
                              ✕
                            </button>
                            {/* Only once a code is typed below: a column of greyed buttons is noise. */}
                            {newIdent !== '' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void edit([
                                    { kind: TourEditKind.replace, index, ident: newIdent },
                                  ])
                                }
                              >
                                {t(CommonKey.toursReplace)} {newIdent}
                              </button>
                            )}
                          </span>
                        </span>
                      </li>
                    ))}
                    {loop && (
                      <li className="muted">
                        {t(CommonKey.toursReturnStop, { ident: editable[0] ?? '' })}
                      </li>
                    )}
                  </ol>
                  <form
                    className="add-stop"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const index = addAt < 0 ? editable.length : addAt;
                      void edit([{ kind: TourEditKind.add, index, ident: newIdent }]);
                    }}
                  >
                    <AirportPicker
                      ariaLabel={t(CommonKey.toursIdent)}
                      placeholder={t(CommonKey.toursIdent)}
                      value={ident}
                      onChange={setIdent}
                    />{' '}
                    <select
                      value={addAt}
                      onChange={(event) => setAddAt(Number(event.target.value))}
                    >
                      {editable.map((stopIdent, index) => (
                        <option key={index} value={index}>
                          {t(CommonKey.toursAddBefore, { ident: stopIdent })}
                        </option>
                      ))}
                      <option value={-1}>{t(CommonKey.toursAddAtEnd)}</option>
                    </select>{' '}
                    <button type="submit" disabled={busy || newIdent === ''}>
                      {t(CommonKey.toursAddStop)}
                    </button>
                  </form>
                  {(tour.rules.flightRules !== FlightRules.vfr || hasIfr) && (
                    <p className="tour-actions">
                      <button
                        type="button"
                        disabled={busy}
                        title={t(CommonKey.ifrHint)}
                        onClick={() =>
                          void run(async () => {
                            const planned = await api.planIfrRoutes(tour.id);
                            onChanged(planned);
                            onMessage({
                              text: t(CommonKey.ifrPlanned, {
                                count: planned.legs.length,
                                cycle: planned.legs[0]?.ifr?.cycle ?? '?',
                              }),
                            });
                          })
                        }
                      >
                        {t(hasIfr ? CommonKey.ifrReplan : CommonKey.ifrPlan)}
                      </button>{' '}
                      <button
                        type="button"
                        disabled={busy}
                        title={t(CommonKey.ifrPlanByWindHint)}
                        onClick={() =>
                          void run(async () => {
                            const planned = await api.planIfrRoutes(tour.id, true);
                            onChanged(planned);
                            onMessage({
                              text: t(CommonKey.ifrPlanned, {
                                count: planned.legs.length,
                                cycle: planned.legs[0]?.ifr?.cycle ?? '?',
                              }),
                            });
                          })
                        }
                      >
                        {t(CommonKey.ifrPlanByWind)}
                      </button>{' '}
                      {hasIfr && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                onChanged(await api.clearIfrRoutes(tour.id));
                                onMessage({ text: t(CommonKey.ifrCleared) });
                              })
                            }
                          >
                            {t(CommonKey.ifrClear)}
                          </button>{' '}
                        </>
                      )}
                    </p>
                  )}

                  <h4>{t(CommonKey.toursLegs)}</h4>
                  <LegTable
                    legs={tour.legs}
                    airports={tour.stops}
                    visualRules={tour.aircraft.profile.visualRules}
                    {...(tour.type === TourType.hubAndSpoke
                      ? { spokes: legSpokes(tour.stops.map((stop) => stop.ident)) }
                      : {})}
                    notes={legWarnings(tour.warnings, tour.legs, t)}
                    sightWaypoint={sightWaypointFor}
                    saved
                    rowClass={(index) => {
                      const outcome = results.get(index)?.outcome;
                      return outcome === undefined ? undefined : `leg-${outcome}`;
                    }}
                    details={(leg, index) => (
                      <>
                        <RuleList
                          lines={legRuleLines(leg, i18n.language, legCustoms(tour, index))}
                          heading={<p className="rule-heading">{t(CommonKey.rulesLegTitle)}</p>}
                        />
                        <LegRulesEditor
                          key={`${tour.id}-${leg.from}-${leg.to}`}
                          leg={leg}
                          busy={busy}
                          onSave={(rules, waypoints) =>
                            run(async () => {
                              onChanged(
                                await api.updateTour(tour.id, {
                                  legs: [{ index, rules, waypoints }],
                                }),
                              );
                              onMessage({ text: t(CommonKey.rulesFormSaved) });
                            })
                          }
                        />
                        {legBriefingIn(leg.booklet, i18n.language) !== undefined && (
                          <>
                            <p className="rule-heading">{t(CommonKey.briefingLegTitle)}</p>
                            <Markdown
                              text={legBriefingIn(leg.booklet, i18n.language) ?? ''}
                              headingBase={LegBriefingHeading}
                            />
                          </>
                        )}
                        <LegBriefingEditor
                          key={`briefing-${tour.id}-${leg.from}-${leg.to}`}
                          booklet={leg.booklet}
                          locales={locales}
                          busy={busy}
                          onSave={(booklet) =>
                            run(async () => {
                              onChanged(
                                await api.updateTour(tour.id, { legs: [{ index, booklet }] }),
                              );
                              onMessage({ text: t(CommonKey.briefingSaved) });
                            })
                          }
                        />
                      </>
                    )}
                  />
                </>
              )}
              {part === EditPart.rules && (
                <>
                  <RuleList
                    lines={tourRuleLines(tour.rules, i18n.language)}
                    heading={<h4>{t(CommonKey.rulesTitle)}</h4>}
                  />
                  <TourRulesEditor
                    key={tour.id}
                    rules={tour.rules}
                    busy={busy}
                    onSave={(rules) =>
                      run(async () => {
                        onChanged(await api.updateTour(tour.id, { rules }));
                        onMessage({ text: t(CommonKey.rulesFormSaved) });
                      })
                    }
                  />
                </>
              )}
              {part === EditPart.look && (
                <>
                  <h4>{t(CommonKey.toursSectionDetails)}</h4>
                  <form
                    className="tour-details"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveDetails();
                    }}
                  >
                    <label>
                      {t(CommonKey.toursName)}{' '}
                      <input
                        value={name}
                        maxLength={TourLimit.maxNameLength}
                        aria-invalid={name.trim() === ''}
                        onChange={(event) => typeDetail('name')(event.target.value)}
                      />
                    </label>
                    {name.trim() === '' && (
                      <p className="error" role="alert">
                        {t(CommonKey.toursNameRequired)}
                      </p>
                    )}
                    <label>
                      {t(CommonKey.toursPlannedAt)}{' '}
                      <input
                        type="datetime-local"
                        value={plannedAt}
                        onChange={(event) => typeDetail('plannedAt')(event.target.value)}
                      />
                    </label>
                    <label>
                      {t(CommonKey.toursAuthor)}{' '}
                      <input
                        value={authorName}
                        maxLength={TourLimit.maxAuthorLength}
                        onChange={(event) => typeDetail('authorName')(event.target.value)}
                      />
                    </label>
                    <label>
                      {t(CommonKey.toursTags)}{' '}
                      <input
                        value={tags}
                        onChange={(event) => typeDetail('tags')(event.target.value)}
                      />
                    </label>
                    <label>
                      {t(CommonKey.toursDescription)}
                      <textarea
                        value={description}
                        rows={3}
                        maxLength={TourLimit.maxDescriptionLength}
                        onChange={(event) => typeDetail('description')(event.target.value)}
                      />
                    </label>
                  </form>

                  <h4>{t(CommonKey.toursSectionDesign)}</h4>
                  <CoverEditor
                    key={`cover-${tour.id}`}
                    tour={tour}
                    busy={busy}
                    onChoose={(file) =>
                      run(async () => {
                        onChanged(await api.setCover(tour.id, file));
                        onMessage({ text: t(CommonKey.coverSaved) });
                      })
                    }
                    onCredit={(coverCredit) =>
                      run(async () => {
                        onChanged(await api.updateTour(tour.id, { coverCredit }));
                        onMessage({ text: t(CommonKey.coverSaved) });
                      })
                    }
                    onRemove={() =>
                      run(async () => {
                        onChanged(await api.removeCover(tour.id));
                        onMessage({ text: t(CommonKey.coverRemoved) });
                      })
                    }
                  />
                  <TourBriefingEditor
                    key={`briefing-${tour.id}`}
                    name={tour.name}
                    briefings={tour.briefings}
                    locales={locales}
                    busy={busy}
                    onSave={(briefings) =>
                      run(async () => {
                        onChanged(await api.updateTour(tour.id, { briefings }));
                        onMessage({ text: t(CommonKey.briefingSaved) });
                      })
                    }
                  />
                  <SceneryEditor
                    key={`scenery-${tour.id}`}
                    scenery={tour.scenery}
                    busy={busy}
                    onSave={(scenery) =>
                      run(async () => {
                        onChanged(await api.updateTour(tour.id, { scenery }));
                        onMessage({ text: t(CommonKey.scenerySaved) });
                      })
                    }
                  />
                </>
              )}
              {part === EditPart.publish && (
                <>
                  <h4>{t(CommonKey.toursSectionPublish)}</h4>
                  <TourCheck tourId={tour.id} updatedAt={tour.updatedAt} />
                  <PublishPanel tour={tour} />
                  <div className="tour-actions">
                    <button
                      type="button"
                      disabled={busy}
                      className="danger-quiet"
                      onClick={async () => {
                        const confirmed = await confirm({
                          message: t(CommonKey.toursDeleteConfirm, { name: tour.name }),
                          action: t(CommonKey.toursDelete),
                          danger: true,
                        });
                        if (!confirmed) return;
                        void run(async () => {
                          await api.deleteTour(tour.id);
                          onRemoved();
                        });
                      }}
                    >
                      {t(CommonKey.toursDelete)}
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
      {flyTarget !== undefined && (
        <FlyLegDialog
          target={flyTarget}
          onClose={() => setFlyTarget(undefined)}
          onStarted={(text) => onMessage({ text })}
        />
      )}
    </div>
  );
}

/** The tour's photo with its credit, as the licence asks. */
/** Who made the tour this one was imported from, with links to the original. */
function TourOriginView({ origin }: { readonly origin: TourOrigin }) {
  const { t } = useTranslation();
  return (
    <aside className="tour-origin" aria-label={t(CommonKey.toursOriginHeading)}>
      <span className="tour-origin-label">{t(CommonKey.toursOriginHeading)}</span>
      <p>
        {t(CommonKey.toursOrigin, { site: origin.site })}{' '}
        <a className="tour-origin-title" href={origin.url} target="_blank" rel="noreferrer">
          {origin.title}
        </a>
        {origin.version !== null && ` v${origin.version}`} {t(CommonKey.toursOriginBy)}{' '}
        {origin.authorUrl === null ? (
          <strong>{origin.author}</strong>
        ) : (
          <a href={origin.authorUrl} target="_blank" rel="noreferrer">
            <strong>{origin.author}</strong>
          </a>
        )}
      </p>
      <p className="muted">{t(CommonKey.toursOriginLicense, { license: origin.license })}</p>
    </aside>
  );
}

function TourPictureView({
  picture,
  onAnother,
}: {
  picture: TourPicture;
  onAnother: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <figure className="tour-picture">
      <a href={picture.pageUrl} target="_blank" rel="noreferrer">
        <img src={picture.imageUrl} alt={picture.title} referrerPolicy="no-referrer" />
      </a>
      <figcaption className="muted">
        {t(CommonKey.toursPictureBy, {
          author: picture.author ?? t(CommonKey.toursPictureUnknownAuthor),
          license: picture.license,
        })}
        {' · '}
        <a href={picture.pageUrl} target="_blank" rel="noreferrer">
          {t(CommonKey.toursPictureSource)}
        </a>{' '}
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onAnother();
            setBusy(false);
          }}
        >
          {t(CommonKey.toursPictureAnother)}
        </button>
      </figcaption>
    </figure>
  );
}

/** Hands a file to the browser's downloads. */
function saveBlob(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url));
}

/** An Event Destination tour's event, with a note when the tour is flown after it. */
function EventLine({
  event,
  plannedAt,
}: {
  readonly event: NonNullable<Tour['event']>;
  readonly plannedAt: string;
}) {
  const { t } = useTranslation();
  const { startDate, endDate } = event;
  const dated = startDate !== undefined && endDate !== undefined;
  const past = dated && eventTiming({ startDate, endDate }, plannedAt) === EventTiming.after;
  return (
    <p className="tour-event">
      {t(CommonKey.toursEvent)}{' '}
      {event.url === null ? (
        <strong>{event.name}</strong>
      ) : (
        <a href={event.url} target="_blank" rel="noreferrer">
          <strong>{event.name}</strong>
        </a>
      )}
      {dated && ` · ${event.startDate} – ${event.endDate}`}
      {event.arrivalUrl !== undefined && (
        <>
          {' · '}
          <a href={event.arrivalUrl} target="_blank" rel="noreferrer">
            {t(CommonKey.toursEventArrival)}
          </a>
        </>
      )}
      {past && <span className="muted"> · {t(CommonKey.toursEventPast)}</span>}
    </p>
  );
}

/** The nearest ancestor that scrolls (the side panel); null when the page itself does. */
function scrollParent(element: Element | null): Element | null {
  for (let node = element?.parentElement ?? null; node !== null; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return document.scrollingElement;
}

/** Back to the list, and the tours before and after the open one as the list shows them. */
function TourNavigation({
  neighbours,
  onBack,
  onOpen,
}: {
  neighbours: TourNeighbours;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { previous, next } = neighbours;
  return (
    <nav className="tour-navigation">
      <button type="button" onClick={onBack}>
        {t(CommonKey.toursBackToList)}
      </button>
      {neighbours.position > 0 && (
        <span className="tour-navigation-steps">
          <button
            type="button"
            disabled={previous === undefined}
            onClick={() => previous !== undefined && onOpen(previous)}
          >
            {t(CommonKey.toursPreviousTour)}
          </button>
          <span className="muted">
            {t(CommonKey.toursListPosition, {
              position: neighbours.position,
              count: neighbours.count,
            })}
          </span>
          <button
            type="button"
            disabled={next === undefined}
            onClick={() => next !== undefined && onOpen(next)}
          >
            {t(CommonKey.toursNextTour)}
          </button>
        </span>
      )}
    </nav>
  );
}

/**
 * IVAO's flight plan form, filled in with the leg: the pilot signs in
 * there and files it (plan, section 22).
 */
function IvaoLink({ tour, index }: { readonly tour: Tour; readonly index: number }) {
  const { t } = useTranslation();
  // Place names come from Wikidata, which can take a few seconds.
  const [busy, setBusy] = useState(false);
  // Made anew at the click: a page open for long would give a departure already past.
  const ownLink = () => {
    const plan = ivaoFlightPlan(tour, index, new Date());
    return plan === undefined ? undefined : ivaoFlightPlanLink(plan);
  };
  // The tour's own plan is the link; a click asks the server for the full one
  // (alternates near the destination, VFR waypoints by settlement name).
  const fallback = ownLink();
  if (fallback === undefined) return null;
  return (
    <>
      {' '}
      <a
        href={fallback}
        target="_blank"
        rel="noreferrer"
        title={t(CommonKey.legsIvaoHint)}
        aria-busy={busy}
        onClick={(event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          void api
            .ivaoFlightPlan(tour.id, index)
            .then(
              ({ link }) => openExternal(link),
              () => openExternal(ownLink() ?? fallback),
            )
            .finally(() => setBusy(false));
        }}
      >
        <BusyLabel busy={busy}>{t(CommonKey.legsIvao)}</BusyLabel>
      </a>
    </>
  );
}
