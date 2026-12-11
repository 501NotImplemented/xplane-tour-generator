/**
 * The sections of the side panel, in the order of the navigation, and the
 * pages inside them: Planning makes every kind of tour, Tours keeps them,
 * Settings holds the paths and the aircraft profiles too.
 */
import { CommonKey } from '@xtour/core';

export const Section = {
  plan: 'plan',
  tours: 'tours',
  fly: 'fly',
  /** The logbook: the flights flown and their statistics. */
  flights: 'flights',
  airports: 'airports',
  settings: 'settings',
} as const;
export type Section = (typeof Section)[keyof typeof Section];

export const SectionLabels: Readonly<Record<Section, CommonKey>> = {
  [Section.plan]: CommonKey.shellPlan,
  [Section.tours]: CommonKey.shellTours,
  [Section.fly]: CommonKey.shellFly,
  [Section.flights]: CommonKey.shellFlights,
  [Section.airports]: CommonKey.shellAirports,
  [Section.settings]: CommonKey.shellSettings,
};

/** What Planning makes: a tour, a grand tour, an airline's network, a ferry. */
export const PlanMode = {
  tour: 'tour',
  grand: 'grand',
  airline: 'airline',
  ferry: 'ferry',
  cycling: 'cycling',
} as const;
export type PlanMode = (typeof PlanMode)[keyof typeof PlanMode];

export const PlanModeLabels: Readonly<Record<PlanMode, CommonKey>> = {
  [PlanMode.tour]: CommonKey.shellPlanTour,
  [PlanMode.grand]: CommonKey.shellGrand,
  [PlanMode.airline]: CommonKey.shellAirlines,
  [PlanMode.ferry]: CommonKey.shellFerry,
  [PlanMode.cycling]: CommonKey.shellCycling,
};

/** The pages of Tours: the tours, the grand tours, the catalogs to take from. */
export const ToursView = {
  tours: 'tours',
  grand: 'grand',
  catalog: 'catalog',
} as const;
export type ToursView = (typeof ToursView)[keyof typeof ToursView];

export const ToursViewLabels: Readonly<Record<ToursView, CommonKey>> = {
  [ToursView.tours]: CommonKey.shellTours,
  [ToursView.grand]: CommonKey.shellGrandTours,
  [ToursView.catalog]: CommonKey.shellCatalog,
};

/** The pages of Settings. */
export const SettingsView = {
  general: 'general',
  paths: 'paths',
  aircraft: 'aircraft',
} as const;
export type SettingsView = (typeof SettingsView)[keyof typeof SettingsView];

export const SettingsViewLabels: Readonly<Record<SettingsView, CommonKey>> = {
  [SettingsView.general]: CommonKey.shellSettingsGeneral,
  [SettingsView.paths]: CommonKey.shellSettingsPaths,
  [SettingsView.aircraft]: CommonKey.shellAircraft,
};

/** The logbook's pages: the flights, their statistics, and the badges they earned. */
export const LogbookView = {
  flights: 'flights',
  statistics: 'statistics',
  badges: 'badges',
} as const;
export type LogbookView = (typeof LogbookView)[keyof typeof LogbookView];

export const LogbookViewLabels: Readonly<Record<LogbookView, CommonKey>> = {
  [LogbookView.flights]: CommonKey.logbookFlights,
  [LogbookView.statistics]: CommonKey.shellStatistics,
  [LogbookView.badges]: CommonKey.logbookBadges,
};

/** Where each page is kept between visits. */
export const ViewStorageKey = {
  section: 'xtour.section',
  plan: 'xtour.plan.mode',
  tours: 'xtour.tours.view',
  settings: 'xtour.settings.view',
  logbook: 'xtour.logbook.view',
} as const;
type ViewStorageKey = (typeof ViewStorageKey)[keyof typeof ViewStorageKey];

/**
 * Sections of earlier versions and where they live now: the section, and
 * the page to open in it.
 */
const FormerSections: Readonly<
  Record<
    string,
    { readonly section: Section; readonly key?: ViewStorageKey; readonly view?: string }
  >
> = {
  statistics: {
    section: Section.flights,
    key: ViewStorageKey.logbook,
    view: LogbookView.statistics,
  },
  series: { section: Section.plan, key: ViewStorageKey.plan, view: PlanMode.grand },
  grand: { section: Section.tours, key: ViewStorageKey.tours, view: ToursView.grand },
  catalog: { section: Section.tours, key: ViewStorageKey.tours, view: ToursView.catalog },
  airlines: { section: Section.plan, key: ViewStorageKey.plan, view: PlanMode.airline },
  ferry: { section: Section.plan, key: ViewStorageKey.plan, view: PlanMode.ferry },
  aircraft: {
    section: Section.settings,
    key: ViewStorageKey.settings,
    view: SettingsView.aircraft,
  },
};

/** The section last open; a section of an earlier version opens where it went. */
export function loadSection(): Section {
  const stored = globalThis.localStorage?.getItem(ViewStorageKey.section) ?? '';
  const former = FormerSections[stored];
  if (former !== undefined) {
    if (former.key !== undefined && former.view !== undefined)
      globalThis.localStorage?.setItem(former.key, former.view);
    globalThis.localStorage?.setItem(ViewStorageKey.section, former.section);
    return former.section;
  }
  return Object.values(Section).includes(stored as Section) ? (stored as Section) : Section.plan;
}

export function saveSection(section: Section): void {
  localStorage.setItem(ViewStorageKey.section, section);
}

/** A page last open inside a section, or the first one. */
export function loadView<View extends string>(
  key: ViewStorageKey,
  views: Readonly<Record<string, View>>,
): View {
  const all = Object.values(views);
  const stored = globalThis.localStorage?.getItem(key);
  return all.includes(stored as View) ? (stored as View) : (all[0] as View);
}

export function saveView(key: ViewStorageKey, view: string): void {
  localStorage.setItem(key, view);
}
