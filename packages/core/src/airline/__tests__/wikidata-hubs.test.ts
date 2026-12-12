import { describe, expect, it } from 'vitest';
import { parseWikidataHubs, wikidataHubsByIcao, wikidataHubsOf } from '../wikidata-hubs';

const row = (airline: string, icao: string, name: string | undefined, hubIcao: string) => ({
  airline: { value: `http://www.wikidata.org/entity/${airline}` },
  icao: { value: icao },
  ...(name === undefined ? {} : { name: { value: name } }),
  hubIcao: { value: hubIcao },
});

const answer = {
  results: {
    bindings: [
      row('Q1', 'AUI', 'Ukraine International Airlines', 'UKBB'),
      row('Q1', 'AUI', 'Ukraine International Airlines', 'UKLL'),
      row('Q1', 'AUI', 'Ukraine International Airlines', 'UKBB'),
      row('Q2', 'KHK', 'Kharkiv Airlines', 'UKHH'),
      // One code, two airlines of different years.
      row('Q3', 'UKR', 'Air Ukraine', 'UKBB'),
      row('Q4', 'UKR', 'Ukrainian Mediterranean Airlines', 'UKKK'),
      // Not codes the app can use.
      row('Q5', 'U2', 'easyJet', 'EGGW'),
      row('Q6', 'XYZ', undefined, 'not an airport'),
      row('Q7', 'XYW', undefined, 'K1'),
    ],
  },
};

describe('Wikidata hubs', () => {
  it('reads each airline once with its hubs, leaving out what is no code', () => {
    expect(parseWikidataHubs(answer)).toEqual([
      { icao: 'AUI', name: 'Ukraine International Airlines', hubs: ['UKBB', 'UKLL'] },
      { icao: 'KHK', name: 'Kharkiv Airlines', hubs: ['UKHH'] },
      { icao: 'UKR', name: 'Air Ukraine', hubs: ['UKBB'] },
      { icao: 'UKR', name: 'Ukrainian Mediterranean Airlines', hubs: ['UKKK'] },
    ]);
    expect(parseWikidataHubs({ nothing: true })).toEqual([]);
    expect(parseWikidataHubs(null)).toEqual([]);
  });

  it('gives the hubs by code, and by name when a code is shared', () => {
    const byIcao = wikidataHubsByIcao(parseWikidataHubs(answer));
    expect(wikidataHubsOf({ icao: 'KHK', name: 'Kharkov Airlines' }, byIcao)).toEqual(['UKHH']);
    expect(wikidataHubsOf({ icao: 'UKR', name: 'Air Ukraine' }, byIcao)).toEqual(['UKBB']);
    expect(wikidataHubsOf({ icao: 'UKR', name: 'Some Airline' }, byIcao)).toBeUndefined();
    expect(wikidataHubsOf({ icao: 'LOT', name: 'LOT' }, byIcao)).toBeUndefined();
  });
});
