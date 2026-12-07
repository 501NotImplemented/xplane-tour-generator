import { describe, expect, it } from 'vitest';
import { RouteTopology } from '../generator.constants';
import type { GeneratorAirport, RouteCandidate } from '../generator-types';
import { HybridErrorCode, HybridNoteCode, hybridAirports } from '../hybrid';

const airport = (ident: string): GeneratorAirport => ({
  ident,
  name: ident,
  latitude: 0,
  longitude: 0,
  kind: 'land',
  closed: false,
  isoCountry: 'UA',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [],
});

const candidate = (...idents: string[]): RouteCandidate =>
  ({ airports: idents.map(airport) }) as unknown as RouteCandidate;

const idents = (route: { airports: readonly GeneratorAirport[] }) =>
  route.airports.map((entry) => entry.ident);

const loops = [
  candidate('B', 'P1', 'P2', 'P3', 'B'),
  candidate('B', 'Q1', 'Q2', 'Q3', 'B'),
  candidate('B', 'R1', 'R2', 'R3', 'B'),
];
const loop = RouteTopology.radialLoop;

describe('hybrid tour builder', () => {
  it('joins a third of each of three candidates, with a leg where they do not meet', () => {
    const route = hybridAirports(
      [loops],
      [
        { rank: 1, from: 0, to: 1 },
        { rank: 2, from: 2, to: 3 },
        { rank: 3, from: 3, to: 4 },
      ],
      loop,
      { departure: 'B' },
    );
    expect(idents(route)).toEqual(['B', 'P1', 'Q2', 'Q3', 'R3', 'B']);
    expect(route.notes).toEqual([
      { code: HybridNoteCode.joined, leg: 1 },
      { code: HybridNoteCode.joined, leg: 3 },
    ]);
  });

  it('lets pieces that meet run on, and brings a loop back to its base', () => {
    const route = hybridAirports(
      [[candidate('B', 'P1', 'X', 'P3', 'B'), candidate('B', 'Q1', 'X', 'Q3', 'B')]],
      [
        { rank: 1, from: 0, to: 2 },
        { rank: 2, from: 2, to: 3 },
      ],
      loop,
      { departure: 'B' },
    );
    expect(idents(route)).toEqual(['B', 'P1', 'X', 'Q3', 'B']);
    expect(route.notes).toEqual([{ code: HybridNoteCode.returned, leg: 3 }]);
  });

  it('notes a stop used twice and ends that are not the request’s', () => {
    const route = hybridAirports(
      [[candidate('A', 'S', 'T', 'Z'), candidate('A', 'U', 'S', 'Y')]],
      [
        { rank: 1, from: 0, to: 2 },
        { rank: 2, from: 1, to: 3 },
      ],
      RouteTopology.pointToPoint,
      { departure: 'A', destination: 'Z' },
    );
    expect(idents(route)).toEqual(['A', 'S', 'T', 'U', 'S', 'Y']);
    expect(route.notes).toContainEqual({ code: HybridNoteCode.repeated, ident: 'S' });
    expect(route.notes).toContainEqual({ code: HybridNoteCode.otherEnd, ident: 'Y' });
    expect(route.notes.some((note) => note.code === HybridNoteCode.returned)).toBe(false);
  });

  it('takes pieces from the candidates of other runs', () => {
    const other = [candidate('C', 'S1', 'S2', 'C'), candidate('C', 'T1', 'T2', 'T3', 'C')];
    const route = hybridAirports(
      [loops, other],
      [
        { rank: 1, from: 0, to: 2 },
        { run: 1, rank: 2, from: 1, to: 3 },
        { run: 0, rank: 3, from: 3, to: 4 },
      ],
      loop,
      { departure: 'B' },
    );
    expect(idents(route)).toEqual(['B', 'P1', 'P2', 'T1', 'T2', 'T3', 'R3', 'B']);
    expect(route.notes).toEqual([
      { code: HybridNoteCode.joined, leg: 2 },
      { code: HybridNoteCode.joined, leg: 5 },
    ]);
  });

  it('refuses pieces outside the candidates', () => {
    const refuse = (sections: { run?: number; rank: number; from: number; to: number }[]) => () =>
      hybridAirports([loops], sections, loop, { departure: 'B' });
    expect(refuse([])).toThrow(expect.objectContaining({ code: HybridErrorCode.noSection }));
    expect(refuse([{ rank: 4, from: 0, to: 1 }])).toThrow(
      expect.objectContaining({ code: HybridErrorCode.badSection }),
    );
    expect(refuse([{ rank: 1, from: 2, to: 2 }])).toThrow(
      expect.objectContaining({ code: HybridErrorCode.badSection }),
    );
    expect(refuse([{ rank: 1, from: 3, to: 5 }])).toThrow(
      expect.objectContaining({ code: HybridErrorCode.badSection }),
    );
    expect(refuse([{ run: 1, rank: 1, from: 0, to: 1 }])).toThrow(
      expect.objectContaining({ code: HybridErrorCode.badSection }),
    );
  });
});
