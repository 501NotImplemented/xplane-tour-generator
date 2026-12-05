/** Names and limits of the Country Grand Tour (plan, section 3.10). */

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
  maxCountries: 5,
  maxRegions: 40,
  /** Legs per stage. */
  minStageLegs: 2,
  maxStageLegs: 30,
  defaultStageLegs: 6,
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
