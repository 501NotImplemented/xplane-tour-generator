/**
 * Names and limits of the canonical tour format (plan, section 13). The
 * format is versioned: `schemaVersion` changes only when a reader of an
 * older version could misread a newer file. Fields reserved for later
 * phases (rules beyond the MVP, side loops, overfly waypoints, per-leg
 * booklet text) are part of version 1 already, so later phases add
 * features without a new version.
 */

export const TourFormat = {
  schemaVersion: 1,
  firstVersion: '1.0.0',
  /** Extension of a tour package (a zip archive, section 13). */
  packageExtension: '.xtour',
  /** Library folder in the application's data folder. */
  folder: 'tours',
  /** Earlier versions of edited tours, by tour id. */
  historyFolder: 'history',
  /** Deleted tours: moved here, not erased. */
  trashFolder: 'trash',
  fileExtension: '.json',
} as const;

export const TourType = {
  pointToPoint: 'point-to-point',
  radialLoop: 'radial-loop',
  /** Separate routes from one base, each back to it; flown in any order. */
  hubAndSpoke: 'hub-and-spoke',
  /** One-way delivery flight; its stops carry a classification. */
  ferry: 'ferry',
  eventDestination: 'event-destination',
  /** Made or edited by hand, no topology rule. */
  free: 'free',
} as const;
export type TourType = (typeof TourType)[keyof typeof TourType];

export const StopRole = {
  departure: 'departure',
  stop: 'stop',
  destination: 'destination',
  /** The last stop of a loop: the departure again. */
  return: 'return',
} as const;
export type StopRole = (typeof StopRole)[keyof typeof StopRole];

/** Why a stop is there, beyond being on the way (`TourStop.classification`). */
export const StopClassification = {
  /** An airport of entry for customs and border control (customs.ts). */
  customs: 'customs',
  /** Ferry flights: a stop for fuel; several reasons are joined by "+". */
  fuel: 'fuel',
  /** Ferry flights: the crew's day ends here. */
  overnight: 'overnight',
} as const;
export type StopClassification = (typeof StopClassification)[keyof typeof StopClassification];

/** Who put an airport into the route. */
export const StopOrigin = {
  user: 'user',
  generator: 'generator',
  import: 'import',
} as const;
export type StopOrigin = (typeof StopOrigin)[keyof typeof StopOrigin];

export const LegOrder = {
  inOrder: 'in-order',
  anyOrder: 'any-order',
} as const;
export type LegOrder = (typeof LegOrder)[keyof typeof LegOrder];

/** What a landing at a listed alternate counts for (section 13, "Tour rules"). */
export const DiversionCredit = {
  /** The leg is completed and marked as a diversion (default). */
  completed: 'completed',
  refly: 'refly',
  partial: 'partial',
} as const;
export type DiversionCredit = (typeof DiversionCredit)[keyof typeof DiversionCredit];

export const FlightRules = {
  vfr: 'vfr',
  ifr: 'ifr',
  any: 'any',
} as const;
export type FlightRules = (typeof FlightRules)[keyof typeof FlightRules];

export const TourStatus = {
  planned: 'planned',
  inProgress: 'in-progress',
  completed: 'completed',
} as const;
export type TourStatus = (typeof TourStatus)[keyof typeof TourStatus];

export const TourSource = {
  generator: 'generator',
  user: 'user',
  import: 'import',
} as const;
export type TourSource = (typeof TourSource)[keyof typeof TourSource];

/** What a leg's waypoint asks for at an airport, instead of passing a point. */
export const WaypointAction = {
  /** Touch down and take off again without stopping; the leg goes on. */
  touchAndGo: 'touch-and-go',
  /** Fly low along the runway without touching down; the leg goes on. */
  lowPass: 'low-pass',
} as const;
export type WaypointAction = (typeof WaypointAction)[keyof typeof WaypointAction];

export const TourLimit = {
  maxNameLength: 100,
  maxDescriptionLength: 4000,
  maxTags: 20,
  maxTagLength: 40,
  /**
   * Airports in a route, the return of a loop included: no limit a real
   * tour reaches (a flight round the world in its hundreds of hops is one
   * tour), only a guard against a broken file.
   */
  maxStops: 10_000,
  /** Points on one leg's way: a long plan is thinned to this many. */
  maxWaypoints: 60,
  minStops: 2,
  maxAuthorLength: 100,
  maxBookletLength: 20_000,
  /** Briefing languages of a tour or a leg. */
  maxBriefingLanguages: 20,
  /** Scenery a tour recommends or requires. */
  maxScenery: 20,
} as const;

/** The author's cover image of a tour: stored beside the library, packed in `.xtour`. */
export const CoverFormat = {
  /** Library subfolder: `<tour id>.<extension>`. */
  folder: 'covers',
  /** In a package: `media/cover.<extension>`. */
  packageName: 'media/cover',
  maxMegabytes: 5,
  maxBytes: 5 * 1024 * 1024,
  maxCreditLength: 300,
} as const;

/** Images a cover may be: shown by every browser, none can run code (no SVG). */
export const CoverMediaType = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const;
export type CoverMediaType = (typeof CoverMediaType)[keyof typeof CoverMediaType];

export const CoverExtension: Readonly<Record<CoverMediaType, string>> = {
  [CoverMediaType.jpeg]: 'jpg',
  [CoverMediaType.png]: 'png',
  [CoverMediaType.webp]: 'webp',
};
