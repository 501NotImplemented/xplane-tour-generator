import { describe, expect, it } from 'vitest';
import { findPartSeries, seriesPart, type SeriesTour } from '../part-series';

const tour = (
  id: string,
  name: string,
  from: string,
  to: string,
  url?: string,
  title = 'Title',
): SeriesTour => ({
  id,
  name,
  from,
  to,
  ...(url === undefined ? {} : { origin: { title, author: 'Pilot', site: 'flightsim.to', url } }),
});

describe('seriesPart', () => {
  it('reads the title and part from the names the import gives', () => {
    expect(seriesPart('AiROGUIDE Flight Plan Pack – Africa (2/6)')).toEqual({
      title: 'AiROGUIDE Flight Plan Pack – Africa',
      number: 2,
    });
    expect(seriesPart('A UK Grand Tour Part 4 UK Scenery North Wales')).toEqual({
      title: 'A UK Grand Tour',
      number: 4,
    });
    expect(seriesPart('Round the long way. Stage 6-10')).toEqual({
      title: 'Round the long way',
      number: 6,
    });
    expect(seriesPart('Round the long way Stage 41-45')).toEqual({
      title: 'Round the long way',
      number: 41,
    });
    expect(
      seriesPart('Italian Alps Tour Navlog PDF + Flight Plan – i-a-t-13-part2-DA62-leg-plans'),
    ).toEqual({ title: 'Italian Alps Tour Navlog PDF + Flight Plan – i-a-t-13', number: 2 });
  });

  it('leaves other names alone', () => {
    expect(seriesPart('Tour de France 2021 (missing stages)')).toBeUndefined();
    expect(seriesPart('Discover Australia')).toBeUndefined();
  });
});

describe('findPartSeries', () => {
  it('joins two or more parts of one title, in the order their ends join', () => {
    const series = findPartSeries([
      tour('a1', 'Solo World Tour (1/5)', 'LBSF', 'CYYR', 'https://x/1'),
      tour('a2', 'Solo World Tour (2/5)', 'BGBW', 'BIRK', 'https://x/1'),
      tour('a3', 'Solo World Tour (3/5)', 'CYYR', 'BGBW', 'https://x/1'),
      tour('a4', 'Solo World Tour (4/5)', 'BIRK', 'LBSF', 'https://x/1'),
      tour('a5', 'Solo World Tour (5/5)', 'EGBK', 'LBSF', 'https://x/1'),
      tour('lone', 'Lonely (1/2)', 'A', 'B'),
      tour('other', 'Discover Australia', 'YSSY', 'YMML'),
    ]);
    expect(series).toEqual([
      {
        name: 'Solo World Tour',
        tourIds: ['a1', 'a3', 'a2', 'a4', 'a5'],
        source: 'Title — Pilot, flightsim.to',
        url: 'https://x/1',
      },
    ]);
  });

  it('numbers parts from separate pages without one url, and skips what it is told to', () => {
    const series = findPartSeries(
      [
        tour('s2', 'Round the long way. Stage 6-10', 'YPPH', 'VABB', 'https://x/2', 'Stage 6-10'),
        tour('s1', 'Round the long way. Stage 1-5', 'NZWP', 'YPPH', 'https://x/1', 'Stage 1-5'),
        tour('s9', 'Round the long way Stage 41-45', 'BIAR', 'KIAH', 'https://x/9', 'Stage 41'),
        tour('c1', 'Concorde Original Flight Plans – Washington (1/2)', 'EGLL', 'EGLL'),
        tour('c2', 'Concorde Original Flight Plans – Washington (2/2)', 'KIAD', 'KIAD'),
      ],
      ['concorde'],
    );
    expect(series).toEqual([
      {
        name: 'Round the long way',
        tourIds: ['s1', 's2', 's9'],
        source: 'Round the long way — Pilot, flightsim.to',
      },
    ]);
  });
});
