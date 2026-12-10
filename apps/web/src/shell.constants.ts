/** The sections of the side panel, in the order of the navigation. */
import { CommonKey } from '@xtour/core';

export const Section = {
  plan: 'plan',
  tours: 'tours',
  grand: 'grand',
  airlines: 'airlines',
  catalog: 'catalog',
  fly: 'fly',
  /** The logbook: the flights flown and their statistics. */
  flights: 'flights',
  ferry: 'ferry',
  /** Aircraft performance profiles: for the ferry planner and for tours. */
  aircraft: 'aircraft',
  airports: 'airports',
  settings: 'settings',
} as const;
export type Section = (typeof Section)[keyof typeof Section];

export const SectionLabels: Readonly<Record<Section, CommonKey>> = {
  [Section.plan]: CommonKey.shellPlan,
  [Section.tours]: CommonKey.shellTours,
  [Section.grand]: CommonKey.shellGrand,
  [Section.airlines]: CommonKey.shellAirlines,
  [Section.catalog]: CommonKey.shellCatalog,
  [Section.fly]: CommonKey.shellFly,
  [Section.flights]: CommonKey.shellFlights,
  [Section.ferry]: CommonKey.shellFerry,
  [Section.aircraft]: CommonKey.shellAircraft,
  [Section.airports]: CommonKey.shellAirports,
  [Section.settings]: CommonKey.shellSettings,
};

const StorageKey = 'xtour.section';

/** Statistics were a section of their own; they are in the logbook now. */
const FormerStatistics = 'statistics';
/** Series were a section of their own; they are made as grand tours now. */
const FormerSeries = 'series';

export function loadSection(): Section {
  const stored = globalThis.localStorage?.getItem(StorageKey);
  if (stored === FormerStatistics) return Section.flights;
  if (stored === FormerSeries) return Section.grand;
  return Object.values(Section).includes(stored as Section) ? (stored as Section) : Section.plan;
}

/** The logbook's two pages: the flights, and their statistics. */
export const LogbookView = {
  flights: 'flights',
  statistics: 'statistics',
} as const;
export type LogbookView = (typeof LogbookView)[keyof typeof LogbookView];

const LogbookViewKey = 'xtour.logbook.view';

export function loadLogbookView(): LogbookView {
  const stored = globalThis.localStorage?.getItem(LogbookViewKey);
  if (stored === LogbookView.statistics) return LogbookView.statistics;
  // Who last looked at the statistics section finds them again.
  return globalThis.localStorage?.getItem(StorageKey) === FormerStatistics
    ? LogbookView.statistics
    : LogbookView.flights;
}

export function saveLogbookView(view: LogbookView): void {
  localStorage.setItem(LogbookViewKey, view);
}

export function saveSection(section: Section): void {
  localStorage.setItem(StorageKey, section);
}
