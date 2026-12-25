import { describe, expect, it } from 'vitest';
import { AircraftClasses, AircraftClassId } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import {
  climbWaypoints,
  CyclingRace,
  highPasses,
  planCyclingEdition,
  raceFormat,
  RaceFormat,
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
    const two = planCyclingEdition(edition, pool, light, { stages: [1, 3] });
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

  // One day from Alpha to Delta, past two towns with a field and one without.
  const point = (name: string, latitude: number, longitude: number): CyclingClimb => ({
    ...town(name, latitude, longitude),
    category: null,
    elevationMeters: null,
  });
  const oneDay: CyclingEdition = {
    ...edition,
    race: CyclingRace.parisRoubaix,
    restDays: [],
    stages: [
      {
        number: 1,
        date: '2027-04-11',
        start: town('Alpha', 45.01, 6.01),
        finish: town('Delta', 46.51, 6.51),
        kind: 'flat, cobbles',
        km: 250,
        climbs: [
          point('Nowhere', 45.25, 7),
          point('Bravo', 45.51, 6.01),
          point('Bravo again', 45.52, 6.01),
          point('Near the finish', 46.45, 6.5),
        ],
      },
    ],
  };

  it('tells the grand tours, the stage races and the one-day races apart', () => {
    expect(raceFormat(edition)).toBe(RaceFormat.grandTour);
    expect(raceFormat({ ...edition, race: CyclingRace.parisNice })).toBe(RaceFormat.stageRace);
    expect(raceFormat(oneDay)).toBe(RaceFormat.oneDay);
  });

  it('flies a one-day race in one leg over its points', () => {
    const plan = planCyclingEdition(oneDay, pool, light);
    expect(plan.legs).toHaveLength(1);
    expect(plan.legs[0]).toMatchObject({ from: 'A', to: 'D', starts: true, finishes: true });
    expect(plan.legs[0]?.waypoints).toHaveLength(4);
  });

  it('lands along a one-day race, each field once, every point still passed in order', () => {
    const plan = planCyclingEdition(oneDay, pool, light, { landings: true });
    expect(plan.legs.map((leg) => [leg.from, leg.to, leg.stage])).toEqual([
      ['A', 'BS', 1],
      ['BS', 'D', 1],
    ]);
    expect(plan.legs.map((leg) => leg.climbs.map((climb) => climb.name))).toEqual([
      ['Nowhere', 'Bravo'],
      ['Bravo again', 'Near the finish'],
    ]);
    expect(plan.legs.map((leg) => [leg.starts, leg.finishes])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('keeps a loop with landings out of the circuits', () => {
    const stage = oneDay.stages[0] as CyclingEdition['stages'][number];
    const loop = { ...oneDay, stages: [{ ...stage, finish: stage.start }] };
    expect(planCyclingEdition(loop, pool, light).circuits).toEqual([1]);
    const landed = planCyclingEdition(loop, pool, light, { landings: true });
    expect(landed.circuits).toEqual([]);
    expect(landed.legs.map((leg) => [leg.from, leg.to])).toEqual([
      ['A', 'BS'],
      ['BS', 'D'],
      ['D', 'A'],
    ]);
  });

  it('names a stage', () => {
    expect(stageTitle(edition.stages[1] as CyclingEdition['stages'][number])).toBe(
      'Stage 2, 2027-07-04: Bravo – Charlie',
    );
    expect(
      stageTitle(oneDay.stages[0] as CyclingEdition['stages'][number], RaceFormat.oneDay),
    ).toBe('One-day race, 2027-04-11: Alpha – Delta');
    expect(climbWaypoints(edition.stages[0] as CyclingEdition['stages'][number])).toEqual([]);
  });
});
