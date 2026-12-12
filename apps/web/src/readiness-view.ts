/**
 * What stands between the pilot and the first tour, decided from the
 * X-Plane and airport database states. Pure, so it is tested without a page.
 */
import {
  AirportDatabaseState,
  type AirportDatabaseStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';

/** Why Planning has no airports to work with. */
export const PlanBlock = {
  /** X-Plane was not found and no folder was chosen. */
  noFolder: 'no-folder',
  /** The airports are being read, or are about to be. */
  reading: 'reading',
  /** Reading the airports failed. */
  failed: 'failed',
} as const;
export type PlanBlock = (typeof PlanBlock)[keyof typeof PlanBlock];

/** Undefined: there are airports to plan with (or the states are not known yet). */
export function planBlock(
  xplane: XPlaneLinkStatus | undefined,
  airports: AirportDatabaseStatus | undefined,
): PlanBlock | undefined {
  if (xplane === undefined || airports === undefined) return undefined;
  // Airports read before (even while they are read again) are enough to plan with.
  if (airports.airportCount > 0) return undefined;
  if (airports.state === AirportDatabaseState.failed) return PlanBlock.failed;
  if (airports.state === AirportDatabaseState.importing) return PlanBlock.reading;
  return xplane.installationPath === null ? PlanBlock.noFolder : PlanBlock.reading;
}

/** Whether a step the app needs is still to do: Settings is marked for it. */
export function needsSetup(
  xplane: XPlaneLinkStatus | undefined,
  airports: AirportDatabaseStatus | undefined,
): boolean {
  if (xplane === undefined || airports === undefined) return false;
  return (
    xplane.installationPath === null ||
    !xplane.pluginInstalled ||
    airports.state === AirportDatabaseState.failed ||
    airports.state === AirportDatabaseState.unavailable
  );
}
