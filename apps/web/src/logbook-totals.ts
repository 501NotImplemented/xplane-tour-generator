/** Sums of X-Plane's logbook for the Logbook section's Flights page. */
import type { LogbookEntry } from '@xtour/core';

/** Hours summed to a tenth, as in the statistics. */
const HoursRounding = 10;

export interface LogbookTotals {
  readonly flights: number;
  readonly hours: number;
  readonly landings: number;
  readonly airports: number;
  readonly aircraft: number;
  readonly since?: string | undefined;
  readonly latest?: string | undefined;
}

/** Sums of X-Plane's logbook as it is: hours, landings, airports, types. */
export function logbookTotals(entries: readonly LogbookEntry[]): LogbookTotals {
  const airports = new Set<string>();
  const aircraft = new Set<string>();
  for (const entry of entries) {
    if (entry.from !== '') airports.add(entry.from);
    if (entry.landings > 0 && entry.to !== '') airports.add(entry.to);
    if (entry.aircraftType !== '') aircraft.add(entry.aircraftType);
  }
  const days = entries
    .map((entry) => entry.date)
    .filter((day) => day !== '')
    .sort();
  return {
    flights: entries.length,
    hours:
      Math.round(entries.reduce((sum, entry) => sum + entry.hours, 0) * HoursRounding) /
      HoursRounding,
    landings: entries.reduce((sum, entry) => sum + entry.landings, 0),
    airports: airports.size,
    aircraft: aircraft.size,
    since: days[0],
    latest: days.at(-1),
  };
}
