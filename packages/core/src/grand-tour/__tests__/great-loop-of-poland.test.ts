import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import { builtInLegBriefing } from '../built-in-grand-tour';
import { GrandTourLimit } from '../grand-tour.constants';
import {
  BuiltInGrandTours,
  GreatLoopOfPoland,
  GreatLoopOfPolandGrandTours,
} from '../great-loop-of-poland';

const Airport = /^EP[A-Z]{2}$/;
const PointIdent = /^[A-Z0-9]{1,12}$/;
/** Poland and its coast, with a margin. */
const Poland = { south: 48.9, north: 55, west: 14, east: 24.2 };

const cards = (grand: typeof GreatLoopOfPoland) =>
  grand.stages.flatMap((stage) => stage.legs.flatMap((leg) => leg.cards));

describe('Great Loop of Poland', () => {
  it('flies the 27 legs of the main route in order, a loop from EPPR', () => {
    const numbers = cards(GreatLoopOfPoland).map((card) => card.number);
    expect(numbers).toEqual(Array.from({ length: 27 }, (_, index) => index + 1));
    const legs = GreatLoopOfPoland.stages.flatMap((stage) => stage.legs);
    expect(legs[0]?.from).toBe('EPPR');
    expect(legs.at(-1)?.to).toBe('EPPR');
    for (const [index, leg] of legs.entries()) {
      if (index > 0) expect(leg.from).toBe(legs[index - 1]?.to);
    }
  });

  it('adds up to the guide’s totals: about 1265 NM and 12 h 39 min', () => {
    const all = cards(GreatLoopOfPoland);
    const nm = all.reduce((sum, card) => sum + card.distanceNm, 0);
    const minutes = all.reduce((sum, card) => sum + card.minutes, 0);
    expect(Math.round(nm)).toBe(1265);
    // The guide's total is the distance at 100 kt; its rows are each rounded.
    expect(Math.round((nm / GreatLoopOfPoland.guideKts) * 60)).toBe(12 * 60 + 39);
    expect(Math.abs(minutes - (12 * 60 + 39))).toBeLessThanOrEqual(1);
  });

  it('has the five Grand Tours with the guide’s distances', () => {
    const totals = GreatLoopOfPolandGrandTours.stages.map((stage) => [
      stage.name,
      Number(
        stage.legs
          .flatMap((leg) => leg.cards)
          .reduce((sum, card) => sum + card.distanceNm, 0)
          .toFixed(1),
      ),
    ]);
    expect(totals).toEqual([
      ['Masuria Grand Tour', 63.1],
      ['Bieszczady Grand Tour', 117.7],
      ['Tatras Grand Tour', 51.9],
      ['Beskids Grand Tour', 63.5],
      ['Coast Grand Tour', 133.2],
    ]);
  });

  it('joins every stage’s legs and keeps every place in Poland', () => {
    for (const grand of BuiltInGrandTours) {
      expect(grand.name.length).toBeLessThanOrEqual(GrandTourLimit.maxNameLength);
      for (const stage of grand.stages) {
        expect(stage.name.length).toBeLessThanOrEqual(GrandTourLimit.maxNameLength);
        for (const [index, leg] of stage.legs.entries()) {
          expect(leg.from).toMatch(Airport);
          expect(leg.to).toMatch(Airport);
          if (index > 0) expect(leg.from).toBe(stage.legs[index - 1]?.to);
          expect(leg.cards.length).toBe((leg.via?.length ?? 0) + 1);
          for (const place of leg.via ?? []) {
            expect(place.ident).toMatch(PointIdent);
            expect(place.latitude).toBeGreaterThan(Poland.south);
            expect(place.latitude).toBeLessThan(Poland.north);
            expect(place.longitude).toBeGreaterThan(Poland.west);
            expect(place.longitude).toBeLessThan(Poland.east);
          }
        }
      }
    }
  });

  it('places the waypoints where the guide’s legs between them say', () => {
    for (const grand of BuiltInGrandTours) {
      for (const leg of grand.stages.flatMap((stage) => stage.legs)) {
        const via = leg.via ?? [];
        for (const [index, place] of via.entries()) {
          const next = via[index + 1];
          const card = leg.cards[index + 1];
          if (next === undefined || card === undefined) continue;
          // Within the guide's rounding and a mile or two of where a town or lake is.
          expect(Math.abs(greatCircleDistanceNm(place, next) - card.distanceNm)).toBeLessThan(2);
        }
      }
    }
  });

  it('briefs a leg from the guide’s rows and cards', () => {
    const coast = GreatLoopOfPoland.stages.at(-1)?.legs[0];
    if (coast === undefined) throw new Error('missing');
    const text = builtInLegBriefing(coast, GreatLoopOfPoland.guideKts);
    expect(text).toContain('**Leg 21: Bagicz → DAR** — Coast: Kołobrzeg → Darłowo');
    expect(text).toContain('True/Mag 064° / 057° · 31.9 NM · 19 min at 100 kt · VFR 1000–2500 ft');
    expect(text).toContain('Appeal 5/5 · Difficulty 3/5');
    expect(text.split('\n---\n')).toHaveLength(6);
    const long = GreatLoopOfPoland.stages[1]?.legs[1];
    if (long === undefined) throw new Error('missing');
    expect(builtInLegBriefing(long, 100)).toContain('1 h 08 min at 100 kt');
  });
});
