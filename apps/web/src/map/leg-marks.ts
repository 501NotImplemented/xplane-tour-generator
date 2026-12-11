/**
 * What the opened legs pass, for the map: each opened leg (LegSights)
 * puts its sights, reporting points and airspaces here once found, and
 * takes them away when it closes. The map draws all of them together.
 */
import { useSyncExternalStore } from 'react';
import type { LegAirspace, ReportingPoint, Sight } from '@xtour/core';
import type { SightWaypointAction } from '../sight-waypoint';

export interface LegMarks {
  readonly sights: readonly Sight[];
  /** The leg's sights can be made its waypoints (a saved tour), named "EDFE–EDOU". */
  readonly waypoint?: { readonly leg: string; readonly action: SightWaypointAction };
  readonly points: readonly ReportingPoint[];
  readonly airspaces: readonly LegAirspace[];
}

export const NoMarks: LegMarks = { sights: [], points: [], airspaces: [] };

const byLeg = new Map<symbol, LegMarks>();
const listeners = new Set<() => void>();
let snapshot: LegMarks = NoMarks;

function changed(): void {
  const all = [...byLeg.values()];
  snapshot =
    all.length === 0
      ? NoMarks
      : {
          sights: all.flatMap((marks) => marks.sights),
          points: all.flatMap((marks) => marks.points),
          airspaces: all.flatMap((marks) => marks.airspaces),
        };
  for (const listener of listeners) listener();
}

/** Puts (or, with undefined, takes away) what one opened leg passes. */
export function setLegMarks(leg: symbol, marks: LegMarks | undefined): void {
  if (marks === undefined) {
    if (!byLeg.delete(leg)) return;
  } else {
    byLeg.set(leg, marks);
  }
  changed();
}

/** A sight on the map: the opened legs it can be made a waypoint of. */
export function sightWaypointsOf(
  id: string,
): { readonly sight: Sight; readonly leg: string; readonly action: SightWaypointAction }[] {
  return [...byLeg.values()].flatMap((marks) => {
    const sight = marks.sights.find((one) => one.id === id);
    return sight === undefined || marks.waypoint === undefined
      ? []
      : [{ sight, ...marks.waypoint }];
  });
}

/** A sight on the map by its id, from any opened leg. */
export function legSightOf(id: string): Sight | undefined {
  return snapshot.sights.find((sight) => sight.id === id);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What every opened leg passes, together. */
export function useLegMarks(): LegMarks {
  return useSyncExternalStore(subscribe, () => snapshot);
}
