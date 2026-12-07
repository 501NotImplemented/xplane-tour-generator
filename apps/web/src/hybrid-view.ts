/**
 * The Hybrid Tour Builder's form (plan, section 4): pieces of the
 * candidates, at first a share of each of the first ones in turn, and the
 * runs of the generator kept in this session to go back to. A piece may
 * come from an earlier run of the same aircraft class; the run shown is
 * run 0, the hybrid's own request.
 */
import {
  CommonKey,
  HybridLimit,
  HybridNoteCode,
  type GeneratorResult,
  type HybridNote,
  type GeneratorRequest,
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

/**
 * The runs a hybrid can take pieces from: the run shown first, then the
 * other runs of the session for the same aircraft class, newest first.
 */
export function hybridRuns(
  shown: GeneratorResult,
  runs: readonly GeneratorResult[],
): GeneratorResult[] {
  const key = runKey(shown);
  const others = runs.filter(
    (run) =>
      run.candidates.length > 0 &&
      run.request.aircraftClass === shown.request.aircraftClass &&
      runKey(run) !== key,
  );
  return [shown, ...others.slice(0, HybridLimit.maxOtherRuns)];
}

/** A section kept valid when its run, its candidate or one end changes. */
export function fixedSection(
  section: HybridSection,
  runs: readonly (readonly RouteCandidate[])[],
): HybridSection {
  const run = Math.min(Math.max(section.run ?? 0, 0), Math.max(runs.length - 1, 0));
  const candidates = runs[run] ?? [];
  const rank = Math.min(Math.max(section.rank, 1), Math.max(candidates.length, 1));
  const last = Math.max((candidates[rank - 1]?.airports.length ?? HybridStart.minAirports) - 1, 1);
  const from = Math.min(Math.max(section.from, 0), last - 1);
  const to = Math.min(Math.max(section.to, from + 1), last);
  return run === 0 ? { rank, from, to } : { run, rank, from, to };
}

/** The value of a piece's candidate in the form's list: its run and rank. */
export function candidateChoice(section: Pick<HybridSection, 'run' | 'rank'>): string {
  return `${section.run ?? 0}:${section.rank}`;
}

export function parseCandidateChoice(value: string): { run: number; rank: number } {
  const [run, rank] = value.split(':').map(Number);
  return { run: run ?? 0, rank: rank ?? 1 };
}

/**
 * What the server is asked for: the shown run's request, the other runs
 * the pieces use (in the order first used) and the pieces numbered by them.
 */
export function hybridPayload(
  sections: readonly HybridSection[],
  runs: readonly GeneratorResult[],
): {
  readonly otherRequests: GeneratorRequest[];
  readonly sections: HybridSection[];
} {
  const used: number[] = [];
  const numbered = sections.map((section) => {
    const run = section.run ?? 0;
    if (run === 0) return { rank: section.rank, from: section.from, to: section.to };
    if (!used.includes(run)) used.push(run);
    return { ...section, run: used.indexOf(run) + 1 };
  });
  const otherRequests = used.flatMap((run) => {
    const request = runs[run]?.request;
    return request === undefined ? [] : [request];
  });
  return { otherRequests, sections: numbered };
}

/** The form's run of a run number `hybridPayload` gave the server. */
export function hybridRunOf(sent: number, sections: readonly HybridSection[]): number {
  if (sent === 0) return 0;
  const used: number[] = [];
  for (const section of sections) {
    const run = section.run ?? 0;
    if (run !== 0 && !used.includes(run)) used.push(run);
  }
  return used[sent - 1] ?? 0;
}

/** How many candidates the runs offer: a hybrid needs two at least. */
export function hybridCandidateCount(runs: readonly GeneratorResult[]): number {
  return runs.reduce((count, run) => count + run.candidates.length, 0);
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
