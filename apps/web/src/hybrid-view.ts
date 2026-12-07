/**
 * The Hybrid Tour Builder's form (plan, section 4): pieces of the
 * candidates, at first a share of each of the first ones in turn, and the
 * runs of the generator kept in this session to go back to.
 */
import {
  CommonKey,
  HybridLimit,
  HybridNoteCode,
  type GeneratorResult,
  type HybridNote,
  type HybridSection,
  type RouteCandidate,
} from '@xtour/core';
import type { TFunction } from 'i18next';

/** The pieces a hybrid starts with (thirds), and the runs kept to go back to. */
export const HybridStart = {
  pieces: 3,
  /** A route has at least a departure and one more airport. */
  minAirports: 2,
} as const;
export const RunHistoryLimit = 10;

/** Pieces to start from: an equal share of the route from each of the first candidates. */
export function startingSections(
  candidates: readonly RouteCandidate[],
  pieces = Math.min(HybridStart.pieces, candidates.length),
): HybridSection[] {
  const sections: HybridSection[] = [];
  for (let index = 0; index < pieces; index += 1) {
    const candidate = candidates[index];
    if (candidate === undefined) break;
    const last = candidate.airports.length - 1;
    const from = Math.min(Math.round((last * index) / pieces), last - 1);
    const to = Math.max(Math.round((last * (index + 1)) / pieces), from + 1);
    sections.push({ rank: index + 1, from, to });
  }
  return sections;
}

/** A section kept valid when its candidate or one end changes. */
export function fixedSection(
  section: HybridSection,
  candidates: readonly RouteCandidate[],
): HybridSection {
  const last = Math.max(
    (candidates[section.rank - 1]?.airports.length ?? HybridStart.minAirports) - 1,
    1,
  );
  const from = Math.min(Math.max(section.from, 0), last - 1);
  const to = Math.min(Math.max(section.to, from + 1), last);
  return { rank: section.rank, from, to };
}

export function canAddSection(sections: readonly HybridSection[]): boolean {
  return sections.length < HybridLimit.maxSections;
}

export function hybridNoteText(note: HybridNote, t: TFunction): string {
  switch (note.code) {
    case HybridNoteCode.joined:
      return t(CommonKey.generatorHybridJoined, { leg: (note.leg ?? 0) + 1 });
    case HybridNoteCode.returned:
      return t(CommonKey.generatorHybridReturned, { leg: (note.leg ?? 0) + 1 });
    case HybridNoteCode.repeated:
      return t(CommonKey.generatorHybridRepeated, { ident: note.ident ?? '' });
    case HybridNoteCode.otherStart:
      return t(CommonKey.generatorHybridOtherStart, { ident: note.ident ?? '' });
    case HybridNoteCode.otherEnd:
      return t(CommonKey.generatorHybridOtherEnd, { ident: note.ident ?? '' });
  }
}

/** One run of the generator, newest first; the same request again moves to the front. */
export function withRun(runs: readonly GeneratorResult[], run: GeneratorResult): GeneratorResult[] {
  if (run.candidates.length === 0) return [...runs];
  const key = runKey(run);
  return [run, ...runs.filter((other) => runKey(other) !== key)].slice(0, RunHistoryLimit);
}

export function runKey(run: GeneratorResult): string {
  return JSON.stringify(run.request);
}
