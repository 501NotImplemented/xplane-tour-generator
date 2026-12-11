/**
 * Numbers of what a leg passes: sights from Wikidata and VFR reporting
 * points from openAIP. Distances in nautical miles.
 */

/** What a sight is, for its label; each comes from Wikidata classes below. */
export const SightKind = {
  castle: 'castle',
  palace: 'palace',
  fortress: 'fortress',
  ruins: 'ruins',
  cathedral: 'cathedral',
  monastery: 'monastery',
  monument: 'monument',
  tower: 'tower',
  lighthouse: 'lighthouse',
  bridge: 'bridge',
  dam: 'dam',
  powerPlant: 'power-plant',
  lake: 'lake',
  reservoir: 'reservoir',
  waterfall: 'waterfall',
  mountain: 'mountain',
  volcano: 'volcano',
  island: 'island',
  nationalPark: 'national-park',
} as const;
export type SightKind = (typeof SightKind)[keyof typeof SightKind];

/**
 * The Wikidata classes (P31, "instance of") looked for, and the kind each is
 * shown as. Direct classes only: subclass paths make the query too slow.
 * Rivers are left out: Wikidata places a river at one point (its mouth).
 */
export const SightClasses: Readonly<Record<string, SightKind>> = {
  Q23413: SightKind.castle,
  Q17715832: SightKind.ruins, // castle ruin
  Q57821: SightKind.fortress,
  Q16560: SightKind.palace,
  Q109607: SightKind.ruins,
  Q2977: SightKind.cathedral,
  Q44613: SightKind.monastery,
  Q160742: SightKind.monastery, // abbey
  Q4989906: SightKind.monument,
  Q12518: SightKind.tower,
  Q39715: SightKind.lighthouse,
  Q12280: SightKind.bridge,
  Q12323: SightKind.dam,
  Q134447: SightKind.powerPlant, // nuclear power plant
  Q23397: SightKind.lake,
  Q131681: SightKind.reservoir,
  Q34038: SightKind.waterfall,
  Q8502: SightKind.mountain,
  Q8072: SightKind.volcano,
  Q23442: SightKind.island,
  Q46169: SightKind.nationalPark,
};

/** Stars for how well known a sight is: Wikipedia articles about it (its sitelinks). */
export const SightStars = [
  { sitelinks: 40, stars: 3 },
  { sitelinks: 15, stars: 2 },
  { sitelinks: 6, stars: 1 },
] as const;

/** The sights around the aircraft, on the companion. */
export const SightsAround = {
  /** Sights this close are listed, NM. */
  radiusNm: 15,
  /** At most this many, the nearest first. */
  count: 5,
  /** Within this the aircraft is over it: about 1 km, NM. */
  overNm: 0.54,
  /** Below this ground speed no time to reach is given, knots. */
  minGroundSpeedKnots: 30,
  /** Clock positions 10 to 2 are ahead: a time to reach is given for them. */
  aheadClockSpan: 2,
} as const;

export const SightLimit = {
  /** How far off the course line a sight may be: a short detour in VFR. */
  corridorNm: 5,
  /** Of one kind at most, so five hills do not crowd out the one castle. */
  perKind: 2,
  /** Sights this close together are one place: the best known stands for them. */
  clusterNm: 1.5,
  /** Wikipedia articles an item needs (its sitelinks): fewer is too obscure. */
  minSitelinks: 3,
  /** Items asked from Wikidata per box before the corridor and ranking. */
  queryLimit: 150,
  /** The leg is searched in boxes of about this length along the route. */
  segmentNm: 25,
  /** Longer legs are flown high and fast: no sights are looked for. */
  maxLegNm: 400,
  /** A sight this close to an end airport is part of the circuit, not the route. */
  airportClearanceNm: 2,
  /** Found sights are looked up again after this many days. */
  cacheDays: 90,
  /** Boxes are widened as at this latitude at most, short of the pole. */
  maxBoxLatitude: 85,
} as const;

/**
 * How many sights a leg shows (plan, section 22, ideas from AiROGUIDE,
 * item 2): the pilot's "fewer / more", as a quota per 20 km of the leg.
 */
export const SightDensity = { fewer: 'fewer', normal: 'normal', more: 'more' } as const;
export type SightDensity = (typeof SightDensity)[keyof typeof SightDensity];

export const SightQuota = {
  /** 20 km, NM: the stretch a quota is counted on, and each gets its best sight first. */
  segmentNm: 10.8,
  perSegment: { fewer: 0.5, normal: 1, more: 2 },
  /** However short the leg. */
  min: { fewer: 2, normal: 4, more: 6 },
  /** However long the leg. */
  max: { fewer: 6, normal: 12, more: 24 },
  /** A quarter of the quota may be of one kind, two at least. */
  kindShare: 4,
} as const;

/** Whether a sight is left or right of the course, seen in the direction of flight. */
export const CourseSide = { left: 'left', right: 'right', on: 'on' } as const;
export type CourseSide = (typeof CourseSide)[keyof typeof CourseSide];

export const ReportingPointLimit = {
  /** Reporting points around an end airport: its control zone and approaches. */
  aroundAirportNm: 15,
  /** And those on the way, this close to the course line. */
  corridorNm: 2,
  /** Points shown per end airport. */
  perAirport: 8,
  /** A country's points are fetched again after this many days. */
  cacheDays: 30,
  /** Page size asked from openAIP. */
  pageSize: 1000,
  /** Pages read per country at most. */
  maxPages: 20,
  /** Within this, a point is said to be "at" the course line. */
  onCourseNm: 0.5,
} as const;

/** Where the reporting points come from, or why there are none. */
export const ReportingPointSource = {
  openAip: 'openaip',
  /** No openAIP API key in the settings. */
  noKey: 'no-key',
} as const;
export type ReportingPointSource = (typeof ReportingPointSource)[keyof typeof ReportingPointSource];

/** The eight compass points a direction from an airport is told by. */
export const CompassPoint = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
export type CompassPoint = (typeof CompassPoint)[number];
