import { describe, expect, it } from 'vitest';
import type { GeneratorAirport } from '../../generator/generator-types';
import { AircraftClassId } from '../../generator/generator.constants';
import { TourStatus } from '../../tour/tour.constants';
import type { Tour } from '../../tour/tour-types';
import { GrandTargetStatus, GrandTourFormat } from '../grand-tour.constants';
import { grandTourProgress, stageVisits } from '../grand-tour-progress';
import type { GrandTour } from '../grand-tour-types';

const airport = (ident: string, region: string): GeneratorAirport => ({
  ident,
  name: `Field ${ident}`,
  latitude: 49,
  longitude: 30,
  kind: 'land',
  closed: false,
  isoCountry: 'UA',
  isoRegion: region,
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [],
});
const pool = [
  airport('HOME', 'UA-32'),
  airport('AAAA', 'UA-32'),
  airport('BBBB', 'UA-32'),
  airport('CCCC', 'UA-46'),
  airport('DDDD', 'UA-46'),
];

const stage = (from: string, to: string) => ({ from, to });
const tour = (id: string, legs: { from: string; to: string }[], done: number[]): Tour =>
  ({
    id,
    name: `Part ${id}`,
    legs,
    progress: {
      status:
        done.length === 0
          ? TourStatus.planned
          : done.length === legs.length
            ? TourStatus.completed
            : TourStatus.inProgress,
      completedLegs: done,
    },
  }) as unknown as Tour;

const grand: GrandTour = {
  format: GrandTourFormat.name,
  formatVersion: GrandTourFormat.version,
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Kyiv region',
  createdAt: '2027-06-15T06:00:00.000Z',
  updatedAt: '2027-06-15T06:00:00.000Z',
  request: {
    countries: ['UA'],
    regions: [],
    aircraftClass: AircraftClassId.lightPiston,
    start: 'HOME',
    returnHome: false,
    stageLegs: 2,
    skipVisited: true,
    onlyInstalledScenery: false,
    avoidHubs: true,
    allowClosed: false,
    allowMilitary: false,
  },
  targets: ['AAAA', 'BBBB', 'CCCC', 'DDDD'],
  unreachable: [],
  stages: [
    { number: 1, tourId: 't1', idents: ['HOME', 'AAAA', 'BBBB'] },
    { number: 2, tourId: 't2', idents: ['BBBB', 'CCCC', 'DDDD'] },
  ],
  replans: 0,
};

describe('grand tour progress', () => {
  it('counts the stages and visits from anywhere', () => {
    const tours = new Map([
      ['t1', tour('t1', [stage('HOME', 'AAAA'), stage('AAAA', 'BBBB')], [0, 1])],
      ['t2', tour('t2', [stage('BBBB', 'CCCC'), stage('CCCC', 'DDDD')], [])],
    ]);
    // DDDD was landed at outside the tour.
    const view = grandTourProgress(grand, pool, new Set(['DDDD']), tours);
    expect(view.counts).toEqual({ total: 4, visited: 3, planned: 1, remaining: 0, percent: 75 });
    expect(view.currentStage).toBe(2);
    expect(view.targets.find((target) => target.ident === 'CCCC')?.status).toBe(
      GrandTargetStatus.planned,
    );
    expect(view.regions).toEqual([
      { code: 'UA-32', total: 2, visited: 2 },
      { code: 'UA-46', total: 2, visited: 1 },
    ]);
    expect(view.stages.map((entry) => [entry.number, entry.completedLegs, entry.status])).toEqual([
      [1, 2, TourStatus.completed],
      [2, 0, TourStatus.planned],
    ]);
    expect(view.start?.ident).toBe('HOME');
  });

  it('marks a stage whose tour was deleted', () => {
    const view = grandTourProgress(grand, pool, new Set(), new Map());
    expect(view.stages.every((entry) => entry.status === null && entry.name === null)).toBe(true);
    expect(view.currentStage).toBeNull();
    expect(view.counts.remaining).toBe(4);
  });

  it('takes a stage’s visits from its completed legs', () => {
    expect(stageVisits(tour('t', [stage('A', 'B'), stage('B', 'C')], [1]))).toEqual(['B', 'C']);
  });
});
