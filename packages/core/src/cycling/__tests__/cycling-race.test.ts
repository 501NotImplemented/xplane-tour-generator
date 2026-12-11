import { describe, expect, it } from 'vitest';
import { AircraftClasses, AircraftClassId } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import {
  climbWaypoints,
  CyclingRace,
  highPasses,
  planCyclingEdition,
  raceWeeks,
  stageTitle,
  townAirport,
  townFromAirport,
  type CyclingClimb,
  type CyclingEdition,
} from '../cycling-race';

function field(
  ident: string,
  latitude: number,
  longitude: number,
  extra: Partial<GeneratorAirport> = {},
): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'FR',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 900, surface: 'asphalt' }],
    ...extra,
  };
}

const light = AircraftClasses[AircraftClassId.lightPiston];
const town = (name: string, latitude: number, longitude: number) => ({
  name,
  qid: 'Q1',
  latitude,
  longitude,
});

// A made-up edition: towns placed next to the fields below.
const edition: CyclingEdition = {
  id: 'test-race-2027',
  race: CyclingRace.tourDeFrance,
  year: 2027,
  sources: [{ name: 'Test', url: 'https://example.org/', checkedOn: '2026-12-10' }],
  restDays: ['2027-07-05'],
  stages: [
    {
      number: 1,
      date: '2027-07-03',
      start: town('Alpha', 45.01, 6.01),
      finish: town('Bravo', 45.51, 6.01),
      kind: 'flat',
      km: 180,
      climbs: [],
    },
    {
      number: 2,
      date: '2027-07-04',
      start: town('Bravo', 45.51, 6.01),
      finish: town('Charlie', 46.01, 6.51),
      kind: 'mountain',
      km: 160,
      climbs: [
        {
          name: 'Col Test',
          qid: 'Q2',
          latitude: 45.8,
          longitude: 6.3,
          category: 'HC',
          elevationMeters: 2000,
        },
      ],
    },
    {
      number: 3,
      date: '2027-07-06',
      start: town('Delta', 46.51, 6.51),
      finish: town('Nowhere', 60, 20),
      kind: null,
      km: null,
      climbs: [],
    },
  ],
};
const pool = [
  field('A', 45, 6),
  field('B', 45.5, 6),
  field('BS', 45.55, 6.05, { installedScenery: true }),
  field('C', 46, 6.5),
  field('D', 46.5, 6.5),
  field('X', 45.02, 6.02, { closed: true }),
];

describe('cycling race tours', () => {
  it('takes the nearest usable airport for a town, installed scenery preferred', () => {
    expect(townAirport(town('Alpha', 45.01, 6.01), pool, light)?.airport.ident).toBe('A');
    expect(townAirport(town('Bravo', 45.51, 6.01), pool, light)?.airport.ident).toBe('BS');
    expect(townAirport(town('Far', 10, 10), pool, light)).toBeUndefined();
  });

  it('flies the stages in order, with transfers and climbs, and leaves out what it cannot', () => {
    const plan = planCyclingEdition(edition, pool, light);
    expect(plan.legs.map((leg) => [leg.from, leg.to, leg.stage])).toEqual([
      ['A', 'BS', 1],
      ['BS', 'C', 2],
    ]);
    expect(plan.legs[1]?.waypoints).toMatchObject([
      { name: 'Col Test (2000 m)', radiusNm: 2, elevationFeet: 6562 },
    ]);
    expect(plan.skipped).toEqual([{ stage: 3, town: 'Nowhere' }]);
    const two = planCyclingEdition(edition, pool, light, [1, 3]);
    expect(two.legs).toHaveLength(1);
  });

  it('adds a transfer where the next stage starts elsewhere', () => {
    const moved = {
      ...edition,
      stages: [edition.stages[0], { ...edition.stages[1], start: town('Delta', 46.51, 6.51) }],
    } as CyclingEdition;
    const plan = planCyclingEdition(moved, pool, light);
    expect(plan.legs.map((leg) => [leg.from, leg.to, leg.stage])).toEqual([
      ['A', 'BS', 1],
      ['BS', 'D', null],
      ['D', 'C', 2],
    ]);
  });

  it('flags a pass higher than the class goes, the clearance added', () => {
    const stage = edition.stages[1] as CyclingEdition['stages'][number];
    expect(planCyclingEdition(edition, pool, light).highPasses).toEqual([]);
    const stelvio = {
      ...stage,
      climbs: [{ ...(stage.climbs[0] as CyclingClimb), name: 'Stelvio', elevationMeters: 2758 }],
    };
    expect(highPasses(stelvio, light)).toEqual([]);
    expect(highPasses(stelvio, AircraftClasses[AircraftClassId.ultralight])).toEqual([
      { stage: 2, name: 'Stelvio', elevationFeet: 9049, crossFeet: 10049, ceilingFeet: 10000 },
    ]);
  });

  it('cuts the legs into the race weeks at the rest days, a transfer with its stage', () => {
    const plan = planCyclingEdition(edition, pool, light);
    const weeks = raceWeeks(plan, edition).map((week) => week.map((leg) => leg.stage));
    expect(weeks.flat().filter((stage) => stage !== null)).toEqual(
      plan.legs.map((leg) => leg.stage).filter((stage) => stage !== null),
    );
    expect(weeks.map((week) => week.filter((stage) => stage !== null))).toEqual(
      [[1, 2], [3]]
        .map((week) => week.filter((stage) => plan.legs.some((leg) => leg.stage === stage)))
        .filter((week) => week.length > 0),
    );
    // A transfer opens the week of the stage it leads to.
    for (const week of weeks) expect(week.at(-1)).not.toBeNull();
    expect(raceWeeks(plan, { ...edition, restDays: [] })).toHaveLength(1);
  });

  it('says where a stage town lies from its airport', () => {
    const town = { name: 'Uno', qid: 'Q1', latitude: 45.1, longitude: 6 };
    expect(townFromAirport(town, { latitude: 45, longitude: 6 })).toEqual({
      town: 'Uno',
      distanceNm: 6,
      compass: 'n',
    });
  });

  it('names a stage', () => {
    expect(stageTitle(edition.stages[1] as CyclingEdition['stages'][number])).toBe(
      'Stage 2, 2027-07-04: Bravo – Charlie',
    );
    expect(climbWaypoints(edition.stages[0] as CyclingEdition['stages'][number])).toEqual([]);
  });
});
