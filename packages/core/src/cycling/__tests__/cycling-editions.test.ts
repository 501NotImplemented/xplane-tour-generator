import { describe, expect, it } from 'vitest';
import { CyclingRace } from '../cycling-race';
import { CyclingEditions } from '../cycling-editions';

const MaxLatitude = 90;
const MaxLongitude = 180;

describe('CyclingEditions', () => {
  it('has one entry per edition, each sourced', () => {
    const ids = CyclingEditions.map((edition) => edition.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const edition of CyclingEditions) {
      expect(Object.values(CyclingRace)).toContain(edition.race);
      expect(edition.id).toBe(`${edition.race}-${edition.year}`);
      expect(edition.sources.length).toBeGreaterThan(0);
      for (const source of edition.sources) expect(source.url).toMatch(/^https:\/\//);
    }
  });

  it('lists stages in order, each placed, one day after another', () => {
    for (const edition of CyclingEditions) {
      expect(edition.stages.length).toBeGreaterThan(0);
      let previous: (typeof edition.stages)[number] | undefined;
      for (const stage of edition.stages) {
        if (previous !== undefined) {
          expect(stage.number).toBeGreaterThan(previous.number);
          expect(stage.date > previous.date).toBe(true);
        }
        expect(stage.date.startsWith(String(edition.year))).toBe(true);
        for (const place of [stage.start, stage.finish, ...stage.climbs]) {
          expect(place.qid).toMatch(/^Q\d+$/);
          expect(Math.abs(place.latitude)).toBeLessThanOrEqual(MaxLatitude);
          expect(Math.abs(place.longitude)).toBeLessThanOrEqual(MaxLongitude);
        }
        previous = stage;
      }
    }
  });
});
