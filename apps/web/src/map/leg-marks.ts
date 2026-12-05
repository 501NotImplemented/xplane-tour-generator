/**
 * What the opened legs pass, for the map: each opened leg (LegSights)
 * puts its sights, reporting points and airspaces here once found, and
 * takes them away when it closes. The map draws all of them together.
 */
import { useSyncExternalStore } from 'react';
import type { LegAirspace, ReportingPoint, Sight } from '@xtour/core';

export interface LegMarks {
  readonly sights: readonly Sight[];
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

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What every opened leg passes, together. */
export function useLegMarks(): LegMarks {
  return useSyncExternalStore(subscribe, () => snapshot);
}
