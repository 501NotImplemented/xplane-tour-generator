/**
 * Numbers of the pilot's badges (plan, section 22, awards slice 3): the
 * ladders of levels, the thresholds of the conditions and the places of
 * the hidden badges.
 */

/** Families: how the badges page groups them, and the shape each is drawn in. */
export const BadgeFamily = {
  airports: 'airports',
  landings: 'landings',
  aircraft: 'aircraft',
  geography: 'geography',
  conditions: 'conditions',
  emergencies: 'emergencies',
  endurance: 'endurance',
  tours: 'tours',
  seasonal: 'seasonal',
  hidden: 'hidden',
} as const;
export type BadgeFamily = (typeof BadgeFamily)[keyof typeof BadgeFamily];

/** Levels: six steps at most (decided with the user 2026-12-10). */
export const BadgeLadder = {
  count: [1, 5, 10, 25, 50, 100],
  /** "Crosswind Cowboy": the strongest crosswind landed in, knots. */
  crosswindKnots: [15, 20, 25],
  hours: [10, 50, 100, 250, 500, 1000],
  nauticalMiles: [1000, 5000, 10_000, 25_000, 50_000, 100_000],
  once: [1],
} as const;

/** Colours of levels 1-2, 3-4, 5 and 6. */
export const BadgeTier = {
  bronze: 'bronze',
  silver: 'silver',
  gold: 'gold',
  platinum: 'platinum',
} as const;
export type BadgeTier = (typeof BadgeTier)[keyof typeof BadgeTier];

/** The tier of each level, level 1 first. */
export const LevelTiers: readonly BadgeTier[] = [
  BadgeTier.bronze,
  BadgeTier.bronze,
  BadgeTier.silver,
  BadgeTier.silver,
  BadgeTier.gold,
  BadgeTier.platinum,
];

/** Where a badge came from: a flight the app recorded, or a logbook line. */
export const BadgeEvidence = {
  track: 'track',
  logbook: 'logbook',
  award: 'award',
} as const;
export type BadgeEvidence = (typeof BadgeEvidence)[keyof typeof BadgeEvidence];

export const BadgeLimit = {
  /** "Thin Air": an airport this high or higher, feet. */
  highAirportFeet: 5000,
  /** "Postage Stamp": the longest runway shorter than this, metres (1,500 ft). */
  shortRunwayMeters: 457,
  /** "Iron Butt": one flight this long, hours. */
  longFlightHours: 6,
  /** "Pattern Rat": touchdowns in one flight back at the same field. */
  patternTouchdowns: 5,
  /** "$100 Hamburger": out and back the same day, each way at most this far, NM. */
  hamburgerNm: 100,
  /** "Lawn Dart": a crash this soon after the last take-off, seconds. */
  lawnDartSeconds: 60,
  /** To the Moon and back, NM (2 × 238,855 mi mean distance). */
  moonAndBackNm: 477_000,
  /** The Arctic and Antarctic Circles, degrees of latitude (2026). */
  polarCircleLatitude: 66.5634,
  /** Near a pole: this latitude or more, degrees. */
  poleLatitude: 89,
  /** Below sea level: an airport this low or lower, feet. */
  belowSeaLevelFeet: -500,
  /** "Greaser": a touchdown this soft or softer, feet per minute. */
  greaserFpm: 60,
  /** "Hat Trick": greasers in a row. */
  hatTrick: 3,
  /** "Crater Maker": a touchdown harder than this that was not a crash, fpm. */
  craterFpm: 600,
  /** A touchdown left again within this long, and touched again soon after, is a bounce, s. */
  bounceSeconds: 8,
  /** "Kangaroo": bounces in one landing. */
  kangarooBounces: 2,
  /** Night: the sun this far below the horizon or more (civil twilight), degrees. */
  nightSunDegrees: -6,
  /** "In the Soup": a landing in visibility below this, statute miles. */
  lowVisibilitySm: 3,
  /** "Singing in the Rain": rain on the aircraft at least this much (0-1). */
  rainRatio: 0.3,
  /** "Brass Monkey" and "Desert Heat": the air on the ground this cold or this hot, °C. */
  coldCelsius: -20,
  hotCelsius: 40,
  /** "Murphy's Law": different systems failed in one flight. */
  murphySystems: 3,
} as const;

/**
 * The oblasts of Ukraine and Crimea (ISO 3166-2:UA) for "Homeland": Kyiv
 * city counts as Kyiv Oblast and Sevastopol as Crimea.
 */
export const UkraineRegions: readonly string[] = [
  'UA-05',
  'UA-07',
  'UA-09',
  'UA-12',
  'UA-14',
  'UA-18',
  'UA-21',
  'UA-23',
  'UA-26',
  'UA-32',
  'UA-35',
  'UA-43',
  'UA-46',
  'UA-48',
  'UA-51',
  'UA-53',
  'UA-56',
  'UA-59',
  'UA-61',
  'UA-63',
  'UA-65',
  'UA-68',
  'UA-71',
  'UA-74',
  'UA-77',
];
/** Cities with the region they count as. */
export const UkraineRegionOf: Readonly<Record<string, string>> = {
  'UA-30': 'UA-32',
  'UA-40': 'UA-43',
};

/** The lines a track can cross. */
export const GlobeLine = {
  equator: 'equator',
  primeMeridian: 'prime-meridian',
  dateLine: 'date-line',
  arcticCircle: 'arctic-circle',
  antarcticCircle: 'antarctic-circle',
} as const;
export type GlobeLine = (typeof GlobeLine)[keyof typeof GlobeLine];

/** A hidden place a track passes: near a point (and in a height band) or inside a polygon. */
export interface HiddenPlace {
  readonly id: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusNm: number;
  /** MSL, feet. */
  readonly minAltitudeFeet?: number;
  readonly maxAltitudeFeet?: number;
}

/** Places passed in the air (positions from Wikipedia's articles). */
export const HiddenPlaces: readonly HiddenPlace[] = [
  // Groom Lake airfield (KXTA).
  { id: 'area-51', latitude: 37.235, longitude: -115.8111, radiusNm: 5 },
  // Loch Ness, low over the water (surface about 16 m above the sea).
  { id: 'loch-ness', latitude: 57.3229, longitude: -4.4244, radiusNm: 4, maxAltitudeFeet: 600 },
  // The summit of Everest, 29,032 ft, flown over above it.
  {
    id: 'everest',
    latitude: 27.9881,
    longitude: 86.925,
    radiusNm: 3,
    minAltitudeFeet: 29_500,
  },
  // The Chernobyl power plant.
  { id: 'chernobyl', latitude: 51.3894, longitude: 30.0989, radiusNm: 5 },
];

/** The Bermuda Triangle: Miami, Bermuda, San Juan. */
export const BermudaTriangle: readonly (readonly [number, number])[] = [
  [25.7617, -80.1918],
  [32.3078, -64.7505],
  [18.4655, -66.1057],
];

/** Hidden badges for landing at an airport, by ident. */
export const LandingPlaces: Readonly<Record<string, string>> = {
  // Antonov's field at Hostomel, home of the An-225 Mriya.
  UKKM: 'mriya',
  // Tenzing-Hillary, Lukla.
  VNLK: 'lukla',
  // Gustaf III, St Barthélemy.
  TFFJ: 'st-barths',
  LXGB: 'gibraltar',
  LFLJ: 'courchevel',
  // Rovaniemi, in December only.
  EFRO: 'santa-village',
};

/** Real-world days (month, day) of the seasonal badges. */
export const SeasonalDays = {
  christmas: [
    [12, 24],
    [12, 25],
  ],
  newYear: [[1, 1]],
  leapDay: [[2, 29]],
  // Independence Day of Ukraine.
  independence: [[8, 24]],
} as const;
export const December = 12;
export const Friday = 5;
export const Thirteenth = 13;
