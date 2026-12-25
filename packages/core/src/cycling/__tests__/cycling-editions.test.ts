import { describe, expect, it } from 'vitest';
import { greatCircleDistanceNm } from '../../geo/great-circle';
import { CyclingRace, CyclingRaceNames, raceFormat, RaceFormat } from '../cycling-race';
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

  it('has the whole World Tour of 2026, and every race named', () => {
    const names = CyclingEditions.map((edition) => CyclingRaceNames[edition.race]);
    expect(names).toEqual(expect.arrayContaining(Object.values(CyclingRaceNames)));
    const count = (format: RaceFormat) =>
      CyclingEditions.filter((edition) => edition.year === 2026 && raceFormat(edition) === format)
        .length;
    // 36 races of the calendar, and Milano–Torino and Paris–Tours.
    expect(count(RaceFormat.grandTour)).toBe(3);
    expect(count(RaceFormat.stageRace)).toBe(12);
    expect(count(RaceFormat.oneDay)).toBe(23);
  });

  it('places a stage no longer than it was ridden', () => {
    const KmPerNm = 1.852;
    for (const edition of CyclingEditions) {
      for (const stage of edition.stages) {
        if (stage.km === null) continue;
        const line = [stage.start, ...stage.climbs, stage.finish];
        const km = line
          .slice(1)
          .reduce(
            (sum, place, index) =>
              sum + greatCircleDistanceNm(line[index] ?? place, place) * KmPerNm,
            0,
          );
        // A town's own point may lie a few km from the line.
        expect(km, `${edition.id} ${stage.number}`).toBeLessThan(stage.km * 1.05 + 5);
      }
    }
  });

  it('has the rest days of every grand tour, none on a day of racing', () => {
    for (const edition of CyclingEditions) {
      if (raceFormat(edition) !== RaceFormat.grandTour) continue;
      // Two at least: they cut the race into its weeks.
      expect(edition.restDays.length, edition.id).toBeGreaterThanOrEqual(2);
      const raced = new Set(edition.stages.map((stage) => stage.date));
      for (const day of edition.restDays)
        expect(raced.has(day), `${edition.id} ${day}`).toBe(false);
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
        for (const place of [stage.start, stage.finish]) {
          expect(place.qid ?? place.osm).toMatch(/^(Q\d+|(node|way|relation)\/\d+)$/);
        }
        // A climb: a Wikidata item, or an OpenStreetMap element.
        for (const climb of stage.climbs) {
          expect(climb.qid ?? climb.osm).toMatch(/^(Q\d+|(node|way|relation)\/\d+)$/);
        }
        for (const place of [stage.start, stage.finish, ...stage.climbs]) {
          expect(Math.abs(place.latitude)).toBeLessThanOrEqual(MaxLatitude);
          expect(Math.abs(place.longitude)).toBeLessThanOrEqual(MaxLongitude);
        }
        previous = stage;
      }
    }
  });
});
