/** The sections of the side panel, in the order of the navigation. */
import { CommonKey } from '@xtour/core';

export const Section = {
  plan: 'plan',
  tours: 'tours',
  grand: 'grand',
  series: 'series',
  airlines: 'airlines',
  catalog: 'catalog',
  fly: 'fly',
  flights: 'flights',
  statistics: 'statistics',
  ferry: 'ferry',
  airports: 'airports',
  settings: 'settings',
} as const;
export type Section = (typeof Section)[keyof typeof Section];

export const SectionLabels: Readonly<Record<Section, CommonKey>> = {
  [Section.plan]: CommonKey.shellPlan,
  [Section.tours]: CommonKey.shellTours,
  [Section.grand]: CommonKey.shellGrand,
  [Section.series]: CommonKey.shellSeries,
  [Section.airlines]: CommonKey.shellAirlines,
  [Section.catalog]: CommonKey.shellCatalog,
  [Section.fly]: CommonKey.shellFly,
  [Section.flights]: CommonKey.shellFlights,
  [Section.statistics]: CommonKey.shellStatistics,
  [Section.ferry]: CommonKey.shellFerry,
  [Section.airports]: CommonKey.shellAirports,
  [Section.settings]: CommonKey.shellSettings,
};

const StorageKey = 'xtour.section';

export function loadSection(): Section {
  const stored = globalThis.localStorage?.getItem(StorageKey);
  return Object.values(Section).includes(stored as Section) ? (stored as Section) : Section.plan;
}

export function saveSection(section: Section): void {
  localStorage.setItem(StorageKey, section);
}
