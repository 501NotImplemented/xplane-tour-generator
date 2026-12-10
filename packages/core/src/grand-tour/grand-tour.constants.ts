/** Names and limits of the Country Grand Tour (plan, section 3.10). */
import { AircraftClassId } from '../generator/generator.constants';

export const GrandTourFormat = {
  name: 'xtour-grand-tour',
  version: 1,
  /** Beside the tours folder, in the application's data folder. */
  folder: 'grand-tours',
  fileExtension: '.json',
  trashFolder: 'trash',
} as const;

export const GrandTourLimit = {
  /** More target airports than this: the area or the filter must be narrower. */
  maxTargets: 1500,
  /** An airline tour's source note (the timetable it was read from). */
  maxSourceLength: 200,
  maxCountries: 5,
  maxRegions: 40,
  /** Legs per stage. */
  minStageLegs: 2,
  maxStageLegs: 30,
  defaultStageLegs: 6,
  /** Flying hours per stage, when stages are cut by hours. */
  minStageHours: 1,
  maxStageHours: 20,
  defaultStageHours: 4,
  /** Corners of a drawn area. */
  minPolygonPoints: 3,
  maxPolygonPoints: 100,
  /** Bounds of a corner, degrees. */
  maxLongitude: 180,
  maxLatitude: 90,
  /** Connecting stops tried between two targets farther apart than a leg. */
  maxConnectors: 4,
  /** 2-opt passes over the whole route; each pass is O(n²). */
  maxImprovementPasses: 40,
  /** A 2-opt move must save more than this, NM (no endless float churn). */
  minImprovementNm: 0.01,
  maxNameLength: 100,
} as const;

/** Where a target airport stands in a grand tour. */
export const GrandTargetStatus = {
  visited: 'visited',
  /** In the stage being flown (the first one not completed). */
  planned: 'planned',
  remaining: 'remaining',
} as const;
export type GrandTargetStatus = (typeof GrandTargetStatus)[keyof typeof GrandTargetStatus];

/** How the route is cut into stages. */
export const GrandStageBy = {
  /** Every N legs (`stageLegs`). */
  legs: 'legs',
  /** When the flying time would pass `stageHours` at the class's cruise speed. */
  hours: 'hours',
  /** A new stage where the route enters another region. */
  region: 'region',
} as const;
export type GrandStageBy = (typeof GrandStageBy)[keyof typeof GrandStageBy];

/**
 * Built-in grand tours to start from (plan, section 3.10): a request the
 * form fills in; the name is a locale key (`grand.examples.<id>`).
 */
export const GrandTourExamples = [
  {
    /** Every land airport of Ukraine for a light piston, one part per oblast. */
    id: 'ua-every-airport',
    request: {
      countries: ['UA'],
      regions: [],
      aircraftClass: AircraftClassId.lightPiston,
      start: 'UKLL',
      returnHome: true,
      stageLegs: 12,
      stageBy: GrandStageBy.region,
      skipVisited: true,
      onlyInstalledScenery: false,
      allowClosed: false,
      allowMilitary: false,
    },
  },
  {
    /** Every public airport of Poland (no military, none closed), parts of four hours. */
    id: 'pl-public-airports',
    request: {
      countries: ['PL'],
      regions: [],
      aircraftClass: AircraftClassId.lightPiston,
      start: 'EPWA',
      returnHome: true,
      stageLegs: 10,
      stageBy: GrandStageBy.hours,
      stageHours: 4,
      skipVisited: true,
      onlyInstalledScenery: false,
      allowClosed: false,
      allowMilitary: false,
    },
  },
] as const;
export type GrandTourExample = (typeof GrandTourExamples)[number];
