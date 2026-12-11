import { describe, expect, it } from 'vitest';
import { RouteTopology, type GeneratorResult, type RouteCandidate } from '@xtour/core';
import { turnField, turnFields } from '../FieldFood';

const candidate = (...idents: string[]): RouteCandidate =>
  ({ airports: idents.map((ident) => ({ ident })) }) as unknown as RouteCandidate;
const run = (topology: RouteTopology, candidates: RouteCandidate[]): GeneratorResult =>
  ({ request: { topology }, candidates }) as unknown as GeneratorResult;

describe('the fields of a $100 hamburger', () => {
  it('is the middle airport of an out-and-back loop', () => {
    expect(turnField(candidate('EDFE', 'EDFZ', 'EDFE'), RouteTopology.radialLoop)).toBe('EDFZ');
    expect(turnField(candidate('EDFE', 'EDFZ', 'EDFM', 'EDFE'), RouteTopology.radialLoop)).toBe(
      undefined,
    );
    expect(turnField(candidate('EDFE', 'EDFZ', 'EDFE'), RouteTopology.hubAndSpoke)).toBe(undefined);
  });

  it('offers the lookup only when every candidate is an out-and-back', () => {
    const lunch = run(RouteTopology.radialLoop, [
      candidate('EDFE', 'EDFZ', 'EDFE'),
      candidate('EDFE', 'EDFM', 'EDFE'),
      candidate('EDFE', 'EDFZ', 'EDFE'),
    ]);
    expect(turnFields(lunch)).toEqual(['EDFZ', 'EDFM']);
    const mixed = run(RouteTopology.radialLoop, [
      candidate('EDFE', 'EDFZ', 'EDFE'),
      candidate('EDFE', 'EDFZ', 'EDFM', 'EDFE'),
    ]);
    expect(turnFields(mixed)).toEqual([]);
    expect(turnFields(undefined)).toEqual([]);
  });
});
