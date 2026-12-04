/**
 * Numbers of the route generator (plan, sections 4, 5 and 8). Leg lengths
 * and radii are in nautical miles, as pilots plan them; runways in meters.
 */

export const AircraftClassId = {
  stol: 'stol',
  lightPiston: 'light-piston',
  turboprop: 'turboprop',
  regionalTurboprop: 'regional-turboprop',
  jet: 'jet',
} as const;
export type AircraftClassId = (typeof AircraftClassId)[keyof typeof AircraftClassId];

/** Runway surfaces as apt.dat names them, grouped for the aircraft classes. */
export const RunwaySurfaces = {
  paved: ['asphalt', 'concrete'],
  soft: ['grass', 'gravel'],
  rough: ['dirt', 'lakebed', 'snow', 'unknown'],
} as const;

export interface AircraftClass {
  readonly id: AircraftClassId;
  readonly minRunwayMeters: number;
  readonly surfaces: readonly string[];
  readonly legNm: { readonly min: number; readonly max: number };
  /** Radius around a leg's destination in which alternates are looked for. */
  readonly diversionNm: number;
  /** VFR GA classes stay away from hubs by default (section 5). */
  readonly avoidHubs: boolean;
}

/** The five built-in classes of section 8: editable defaults, not aircraft data. */
export const AircraftClasses: Readonly<Record<AircraftClassId, AircraftClass>> = {
  [AircraftClassId.stol]: {
    id: AircraftClassId.stol,
    minRunwayMeters: 200,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft, ...RunwaySurfaces.rough],
    legNm: { min: 20, max: 100 },
    diversionNm: 30,
    avoidHubs: true,
  },
  [AircraftClassId.lightPiston]: {
    id: AircraftClassId.lightPiston,
    minRunwayMeters: 500,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft],
    legNm: { min: 40, max: 150 },
    diversionNm: 50,
    avoidHubs: true,
  },
  [AircraftClassId.turboprop]: {
    id: AircraftClassId.turboprop,
    minRunwayMeters: 800,
    surfaces: [...RunwaySurfaces.paved, ...RunwaySurfaces.soft],
    legNm: { min: 60, max: 250 },
    diversionNm: 60,
    avoidHubs: true,
  },
  [AircraftClassId.regionalTurboprop]: {
    id: AircraftClassId.regionalTurboprop,
    minRunwayMeters: 1200,
    surfaces: [...RunwaySurfaces.paved],
    legNm: { min: 100, max: 400 },
    diversionNm: 80,
    avoidHubs: false,
  },
  [AircraftClassId.jet]: {
    id: AircraftClassId.jet,
    minRunwayMeters: 1800,
    surfaces: [...RunwaySurfaces.paved],
    legNm: { min: 200, max: 1500 },
    diversionNm: 120,
    avoidHubs: false,
  },
};

export const RouteTopology = {
  pointToPoint: 'point-to-point',
  radialLoop: 'radial-loop',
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
} as const;

/** OurAirports types the hub rule reads (section 5). */
export const HubType = {
  large: 'large_airport',
  medium: 'medium_airport',
} as const;

/**
 * Weights of the P0 baseline score (section 4), balanced. Daylight fit
 * joins when the daylight calculation exists.
 */
export const ScoreWeight = {
  legFit: 1,
  variety: 1,
  scenery: 1,
  gaSuitability: 1,
  alternates: 1,
  spread: 1,
} as const;

export const ScoreScale = 100;

/**
 * Random choice of the next stop: a stop's weight falls with how far its leg
 * is from the middle of the leg range, but never to zero, so walks differ.
 */
export const ChoiceWeight = {
  floor: 0.15,
  /** Bonus factor for an airport with installed scenery. */
  installedScenery: 1.6,
} as const;

/** A point-to-point leg must bring the destination this much closer (share of the leg). */
export const MinimumProgressShare = 0.3;

/** Runway length buckets (meters) for the variety part of the score. */
export const SizeBuckets: readonly number[] = [800, 1500, 2500];
