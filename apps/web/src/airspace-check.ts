/**
 * Airspaces of the generator's candidates (on request, like the weather
 * check): for each candidate, the restricted, danger and prohibited areas
 * and the controlled airspaces its legs' course lines cross, from openAIP
 * through the same lookup as an opened leg. Pure; CandidateAirspaces.tsx
 * fetches.
 */
import { AirspaceSource, type LegAirspace, type LegAirspaces } from '@xtour/core';
import { AirspaceGroup, airspaceGroup } from './map/leg-mark-layers';

export interface AirspaceHit {
  /** Leg number, from 0. */
  readonly leg: number;
  readonly airspace: LegAirspace;
}

export interface CandidateAirspaces {
  /** Restricted, danger, prohibited and temporary areas, by leg. */
  readonly restricted: readonly AirspaceHit[];
  /** Controlled airspaces (CTR, TMA, CTA, ATZ, MATZ) crossed. */
  readonly controlled: number;
  /** Legs not looked at: an airport unknown or the lookup failed. */
  readonly unknownLegs: number;
}

export const legKey = (from: string, to: string): string => `${from}>${to}`;

/** null for a leg not looked up (or an unknown airport). */
export type AirspacesByLeg = ReadonlyMap<string, LegAirspaces | null>;

export function candidateAirspaces(
  legs: readonly { readonly from: string; readonly to: string }[],
  byLeg: AirspacesByLeg,
): CandidateAirspaces {
  const restricted: AirspaceHit[] = [];
  let controlled = 0;
  let unknownLegs = 0;
  for (const [leg, { from, to }] of legs.entries()) {
    const found = byLeg.get(legKey(from, to));
    if (found == null) {
      unknownLegs += 1;
      continue;
    }
    for (const airspace of found.airspaces) {
      const group = airspaceGroup(airspace.kind);
      if (group === AirspaceGroup.restricted) restricted.push({ leg, airspace });
      else if (group === AirspaceGroup.controlled) controlled += 1;
    }
  }
  return { restricted, controlled, unknownLegs };
}

/** Whether openAIP had no key: nothing can be said of any leg. */
export function needsKey(byLeg: AirspacesByLeg): boolean {
  const answers = [...byLeg.values()].filter((answer) => answer !== null);
  return answers.length > 0 && answers.every((answer) => answer?.source === AirspaceSource.noKey);
}

/** The legs of all candidates, each pair once, to look up. */
export function legsToLookUp(
  candidates: readonly {
    readonly legs: readonly { readonly from: string; readonly to: string }[];
  }[],
): { from: string; to: string }[] {
  const seen = new Map<string, { from: string; to: string }>();
  for (const candidate of candidates) {
    for (const { from, to } of candidate.legs) seen.set(legKey(from, to), { from, to });
  }
  return [...seen.values()];
}
