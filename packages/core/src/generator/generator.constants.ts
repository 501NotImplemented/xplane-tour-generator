/**
 * Numbers of the route generator (plan, sections 4, 5 and 8). Leg lengths
 * and radii are in nautical miles, as pilots plan them; runways in meters.
 */

export const AircraftClassId = {
  ultralight: 'ultralight',
  stol: 'stol',
  lightPiston: 'light-piston',
  turboprop: 'turboprop',
  regionalTurboprop: 'regional-turboprop',
  jet: 'jet',
  /** Floats: water runways only (plan, Phase 5, the Alaska float-plane variant). */
  seaplane: 'seaplane',
  helicopter: 'helicopter',
} as const;
export type AircraftClassId = (typeof AircraftClassId)[keyof typeof AircraftClassId];

/** Runway surfaces as apt.dat names them, grouped for the aircraft classes. */
export const RunwaySurfaces = {
  // A transparent runway lies over a photo of a real one (Gateway airports
  // drawn on orthophotos): Katowice, Larnaca. Counted as paved, else such an
  // airport would be unusable for every class.
  paved: ['asphalt', 'concrete', 'transparent'],
  soft: ['grass', 'gravel'],
  rough: ['dirt', 'lakebed', 'snow', 'unknown'],
} as const;

/** The kinds of runway in apt.dat: land (row 100), water (101), helipad (102). */
export const RunwayKindName = {
  land: 'land',
  water: 'water',
  helipad: 'helipad',
} as const;
export type RunwayKindName = (typeof RunwayKindName)[keyof typeof RunwayKindName];

/** A series' choice of stops by runway surface (plan, section 13). */
export const StopSurface = {
  paved: 'paved',
  unpaved: 'unpaved',
} as const;
export type StopSurface = (typeof StopSurface)[keyof typeof StopSurface];

/** The apt.dat surfaces of each stop surface. */
export const StopSurfaces: Readonly<Record<StopSurface, readonly string[]>> = {
  paved: RunwaySurfaces.paved,
  unpaved: ['grass', 'gravel', 'dirt', 'lakebed', 'snow'],
};

export interface AircraftClass {
  readonly id: AircraftClassId;
  readonly minRunwayMeters: number;
  readonly surfaces: readonly string[];
  readonly legNm: { readonly min: number; readonly max: number };
  /** Radius around a leg's destination in which alternates are looked for. */
  readonly diversionNm: number;
  /** VFR GA classes stay away from hubs by default (section 5). */
  readonly avoidHubs: boolean;
  /** Typical cruise true airspeed, knots: for leg times only. */
  readonly cruiseKts: number;
  /** Flown VFR: legs keep to civil daylight (section 4). */
  readonly visualRules: boolean;
  /** The runways it uses; absent (classes saved before Phase 5): land runways. */
  readonly runwayKinds?: readonly RunwayKindName[] | undefined;
}

/** The kinds of runway a class lands on. */
export function runwayKindsOf(aircraft: AircraftClass): readonly RunwayKindName[] {
  return aircraft.runwayKinds ?? [RunwayKindName.land];
}

/** The built-in classes of section 8: editable defaults, not aircraft data. */
export const AircraftClasses: Readonly<Record<AircraftClassId, AircraftClass>> = {
  /** Microlights, trikes, autogyros, light-sport: short hops from fields and strips. */
  [AircraftClassId.ultralight]: {
    id: AircraftClassId.ultralight,
    minRunwayMeters: 150,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft, ...RunwaySurfaces.rough],
    legNm: { min: 15, max: 60 },
    diversionNm: 20,
    avoidHubs: true,
    cruiseKts: 60,
    visualRules: true,
  },
  [AircraftClassId.stol]: {
    id: AircraftClassId.stol,
    minRunwayMeters: 200,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft, ...RunwaySurfaces.rough],
    legNm: { min: 20, max: 100 },
    diversionNm: 30,
    avoidHubs: true,
    cruiseKts: 85,
    visualRules: true,
  },
  [AircraftClassId.lightPiston]: {
    id: AircraftClassId.lightPiston,
    minRunwayMeters: 500,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft],
    legNm: { min: 40, max: 150 },
    diversionNm: 50,
    avoidHubs: true,
    cruiseKts: 110,
    visualRules: true,
  },
  [AircraftClassId.turboprop]: {
    id: AircraftClassId.turboprop,
    minRunwayMeters: 800,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft],
    legNm: { min: 60, max: 250 },
    diversionNm: 60,
    avoidHubs: true,
    cruiseKts: 150,
    visualRules: true,
  },
  [AircraftClassId.regionalTurboprop]: {
    id: AircraftClassId.regionalTurboprop,
    minRunwayMeters: 1200,
    surfaces: [...RunwaySurfaces.paved],
    legNm: { min: 100, max: 400 },
    diversionNm: 80,
    avoidHubs: false,
    cruiseKts: 270,
    visualRules: false,
  },
  [AircraftClassId.jet]: {
    id: AircraftClassId.jet,
    minRunwayMeters: 1800,
    surfaces: [...RunwaySurfaces.paved],
    legNm: { min: 200, max: 1500 },
    diversionNm: 120,
    avoidHubs: false,
    cruiseKts: 430,
    visualRules: false,
  },
  /** A Beaver or an Otter on floats: lakes, rivers and seaplane bases. */
  [AircraftClassId.seaplane]: {
    id: AircraftClassId.seaplane,
    minRunwayMeters: 500,
    surfaces: ['water'],
    legNm: { min: 15, max: 120 },
    diversionNm: 40,
    avoidHubs: true,
    cruiseKts: 100,
    visualRules: true,
    runwayKinds: [RunwayKindName.water],
  },
  /** Helipads, heliports, and the runways of any airport. */
  [AircraftClassId.helicopter]: {
    id: AircraftClassId.helicopter,
    minRunwayMeters: 10,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft, ...RunwaySurfaces.rough],
    legNm: { min: 10, max: 100 },
    diversionNm: 30,
    avoidHubs: true,
    cruiseKts: 110,
    visualRules: true,
    runwayKinds: [RunwayKindName.land, RunwayKindName.helipad],
  },
};

export const RouteTopology = {
  pointToPoint: 'point-to-point',
  radialLoop: 'radial-loop',
  /** Separate routes from one base, each back to it (plan, section 3.3). */
  hubAndSpoke: 'hub-and-spoke',
} as const;
export type RouteTopology = (typeof RouteTopology)[keyof typeof RouteTopology];

export const GeneratorLimit = {
  defaultCandidates: 5,
  maxCandidates: 10,
  defaultStops: 4,
  maxStops: 20,
  /** Random walks tried per requested candidate. */
  attemptsPerCandidate: 60,
  /** Alternates kept per leg (section 4: 2–3, configurable). */
  alternatesPerLeg: 3,
  /** Hub and Spoke: spokes of a tour, and stops on one spoke before it returns. */
  maxSpokes: 8,
  maxSpokeStops: 3,
  defaultSpokeStops: 1,
} as const;

/**
 * Hub and Spoke: a spoke whose first stop lies within this many degrees of
 * an earlier spoke's (as seen from the base) is drawn less often, so the
 * spokes go out in different directions.
 */
export const SpokeSpread = {
  sameDirectionDegrees: 45,
  sameDirectionWeight: 0.2,
} as const;

/** OurAirports types the hub rule reads (section 5). */
export const HubType = {
  large: 'large_airport',
  medium: 'medium_airport',
} as const;

/** Weights of the P0 baseline score (section 4), balanced. */
export const ScoreWeight = {
  legFit: 1,
  variety: 1,
  scenery: 1,
  gaSuitability: 1,
  alternates: 1,
  spread: 1,
  daylight: 1,
  /** Counted only when the request prefers sights (sight-index.ts). */
  sights: 1,
} as const;

/** The sights part: a leg past this many places worth seeing scores full marks. */
export const SightScore = {
  placesPerLeg: 3,
} as const;

/** A part of the score (section 4), as `ScoreBreakdown` names it. */
export type ScorePart = keyof typeof ScoreWeight;
export const ScoreParts = Object.keys(ScoreWeight) as readonly ScorePart[];

/**
 * The user's weights (section 4, "users should be able to adjust weights
 * and disable criteria"): 0 turns a part off; a part left out keeps its
 * balanced weight.
 */
export type ScoreWeights = { readonly [Part in ScorePart]?: number | undefined };

export const ScoreWeightLimit = {
  min: 0,
  max: 5,
  step: 0.5,
} as const;

/** Every part's weight: the user's where given, else the balanced one. */
export function scoreWeightsOf(custom?: ScoreWeights): Readonly<Record<ScorePart, number>> {
  const weights = { ...ScoreWeight } as Record<ScorePart, number>;
  for (const part of ScoreParts) {
    const value = custom?.[part];
    if (value !== undefined) weights[part] = value;
  }
  return weights;
}

/** Whether the weights leave at least one part on (all off gives no order). */
export function anyScorePartOn(custom?: ScoreWeights): boolean {
  const weights = scoreWeightsOf(custom);
  // The sights part alone orders nothing when the request does not ask for sights.
  return ScoreParts.some((part) => part !== 'sights' && weights[part] > 0);
}

export const ScoreScale = 100;

/**
 * Random choice of the next stop: a stop's weight falls with how far its leg
 * is from the middle of the leg range, but never to zero, so walks differ.
 */
export const ChoiceWeight = {
  floor: 0.15,
  /** Bonus factor for an airport with installed (custom) scenery. */
  installedScenery: 1.6,
  /** Bonus factor for an airport with 3D Gateway scenery (shipped with X-Plane). */
  gateway3d: 1.3,
  /** Bonus factor for an airport of the request's preferred list. */
  preferred: 2,
} as const;

/**
 * The chance, together, of the airports in reach whose scenery waits in a
 * scenery folder (folder-scenery.ts): three stops in four, where there are any.
 */
export const FolderSceneryShare = 0.75;

/**
 * Steering the walk toward places to fly over (must-pass.ts): a stop whose
 * leg passes a place not yet passed weighs up to `weight` times more; a
 * place counts as passed when a leg bends at most `passedNm` for it.
 */
export const MustPassSteer = {
  weight: 6,
  passedNm: 5,
} as const;

/** What an airport's scenery adds to the scenery part of the score, 0 to 1. */
export const SceneryValue = {
  installed: 1,
  /** A pack in a scenery folder: it is there once the pilot installs it. */
  folder: 1,
  gateway3d: 0.6,
  none: 0,
} as const;

/** A point-to-point leg must bring the destination this much closer (share of the leg). */
export const MinimumProgressShare = 0.3;

/** Runway length buckets (meters) for the variety part of the score. */
export const SizeBuckets: readonly number[] = [800, 1500, 2500];

/**
 * Leg times (section 4, daylight). A leg takes its distance at cruise speed
 * plus a fixed allowance for taxi, climb and the circuit; the next leg
 * starts after a turnaround. VFR legs wait for civil daylight at both ends;
 * a wait this long or longer counts as a night stop.
 */
export const Schedule = {
  legOverheadMinutes: 15,
  turnaroundMinutes: 45,
  /** Look for daylight in steps of this many minutes… */
  daylightStepMinutes: 10,
  /** …at most this far ahead (two nights), else the leg is flown in the dark. */
  daylightSearchHours: 48,
  nightStopHours: 6,
} as const;

/**
 * Countries whose airspace is closed to civil flights in reality (ISO
 * 3166-1 alpha-2). A route through one is marked simulation-only (plan,
 * section 4, "Ukraine test tour"); a static list until the airspace
 * module exists (Phase 7).
 */
export const ClosedAirspaceCountries: ReadonlySet<string> = new Set(['UA']);
