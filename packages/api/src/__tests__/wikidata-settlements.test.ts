import { describe, expect, it } from 'vitest';
import {
  nearestSettlementLookup,
  nearestSettlementName,
  settlementQuery,
} from '../wikidata-settlements';

const answer = (...labels: string[]) => ({
  results: { bindings: labels.map((value) => ({ placeLabel: { value } })) },
});

describe('nearest settlement (Wikidata)', () => {
  it('asks for settlements around the point, nearest first', () => {
    const query = settlementQuery({ latitude: 49.83, longitude: 25.5 });
    expect(query).toContain('"Point(25.50000 49.83000)"^^geo:wktLiteral');
    expect(query).toContain('wikibase:radius "10"');
    expect(query).toContain('wd:Q486972');
    expect(query).toContain('ORDER BY ?distance');
  });

  it('takes the nearest one with a name, not a bare item id', () => {
    expect(nearestSettlementName(answer('Q4115189', 'Ivannia'))).toBe('Ivannia');
    expect(nearestSettlementName(answer())).toBeUndefined();
    expect(nearestSettlementName({})).toBeUndefined();
  });

  it('asks once for a point, and leaves a failure unnamed to ask again', async () => {
    const asked: string[] = [];
    let fail = true;
    const lookup = nearestSettlementLookup(async (url) => {
      asked.push(url);
      if (fail) throw new Error('timeout');
      return answer('Brody');
    });
    const point = { latitude: 50.08, longitude: 25.15 };
    expect(await lookup(point)).toBeUndefined();
    fail = false;
    expect(await lookup(point)).toBe('Brody');
    expect(await lookup({ latitude: 50.0801, longitude: 25.1501 })).toBe('Brody');
    expect(asked).toHaveLength(2);
  });
});
