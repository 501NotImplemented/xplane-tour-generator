import { describe, expect, it } from 'vitest';
import type { GeneratorResult, RouteCandidate } from '@xtour/core';
import {
  canAddSection,
  candidateChoice,
  fixedSection,
  hybridCandidateCount,
  hybridPayload,
  hybridRunOf,
  hybridRuns,
  parseCandidateChoice,
  RunHistoryLimit,
  runKey,
  startingSections,
  withRun,
} from '../hybrid-view';

const candidate = (...idents: string[]): RouteCandidate =>
  ({ airports: idents.map((ident) => ({ ident })) }) as unknown as RouteCandidate;

const loops = [
  candidate('B', 'P1', 'P2', 'P3', 'P4', 'B'),
  candidate('B', 'Q1', 'Q2', 'Q3', 'Q4', 'B'),
  candidate('B', 'R1', 'R2', 'R3', 'R4', 'B'),
];

const run = (seed: number, candidates = loops, aircraftClass = 'light-piston'): GeneratorResult =>
  ({ request: { seed, aircraftClass }, candidates }) as unknown as GeneratorResult;

describe('hybrid builder form', () => {
  it('starts with a third of each of the first three candidates, end to end', () => {
    expect(startingSections(loops)).toEqual([
      { rank: 1, from: 0, to: 2 },
      { rank: 2, from: 2, to: 3 },
      { rank: 3, from: 3, to: 5 },
    ]);
    expect(startingSections(loops.slice(0, 2))).toEqual([
      { rank: 1, from: 0, to: 3 },
      { rank: 2, from: 3, to: 5 },
    ]);
  });

  it('keeps a piece inside its candidate and at least one leg long', () => {
    const short = [candidate('A', 'B', 'C'), ...loops];
    expect(fixedSection({ rank: 1, from: 4, to: 9 }, [short])).toEqual({ rank: 1, from: 1, to: 2 });
    expect(fixedSection({ rank: 2, from: 3, to: 1 }, [short])).toEqual({ rank: 2, from: 3, to: 4 });
  });

  it('keeps a piece of another run inside that run', () => {
    const other = [candidate('C', 'S1', 'C')];
    expect(fixedSection({ run: 1, rank: 3, from: 2, to: 5 }, [loops, other])).toEqual({
      run: 1,
      rank: 1,
      from: 1,
      to: 2,
    });
    expect(fixedSection({ run: 4, rank: 1, from: 0, to: 1 }, [loops, other])).toMatchObject({
      run: 1,
    });
    expect(fixedSection({ run: 0, rank: 1, from: 0, to: 1 }, [loops])).toEqual({
      rank: 1,
      from: 0,
      to: 1,
    });
  });

  it('offers the runs of the same aircraft class, the shown one first', () => {
    const shown = run(1);
    const offered = hybridRuns(shown, [run(3), shown, run(2, []), run(4, loops, 'jet'), run(5)]);
    expect(offered.map((entry) => entry.request.seed)).toEqual([1, 3, 5]);
    expect(hybridCandidateCount(offered)).toBe(9);
    expect(hybridCandidateCount([run(1, loops.slice(0, 1))])).toBe(1);
  });

  it('sends only the other runs the pieces use, numbered in order of use', () => {
    const runs = [run(1), run(2), run(3)];
    const sections = [
      { rank: 1, from: 0, to: 1 },
      { run: 2, rank: 1, from: 1, to: 2 },
      { run: 2, rank: 2, from: 2, to: 3 },
    ];
    const payload = hybridPayload(sections, runs);
    expect(payload.otherRequests).toEqual([runs[2]?.request]);
    expect(payload.sections.map((section) => section.run)).toEqual([undefined, 1, 1]);
    expect(hybridRunOf(1, sections)).toBe(2);
    expect(hybridRunOf(0, sections)).toBe(0);
    expect(parseCandidateChoice(candidateChoice({ run: 2, rank: 3 }))).toEqual({ run: 2, rank: 3 });
    expect(candidateChoice({ rank: 1 })).toBe('0:1');
  });

  it('limits the pieces', () => {
    expect(canAddSection(startingSections(loops))).toBe(true);
    expect(canAddSection(Array.from({ length: 10 }, () => ({ rank: 1, from: 0, to: 1 })))).toBe(
      false,
    );
  });

  it('keeps the latest runs, newest first, without repeats or empty ones', () => {
    let runs = withRun([], run(1));
    runs = withRun(runs, run(2));
    runs = withRun(runs, run(1));
    expect(runs.map(runKey)).toEqual([runKey(run(1)), runKey(run(2))]);
    expect(withRun(runs, run(3, []))).toHaveLength(2);
    for (let seed = 10; seed < 30; seed += 1) runs = withRun(runs, run(seed));
    expect(runs).toHaveLength(RunHistoryLimit);
  });
});
