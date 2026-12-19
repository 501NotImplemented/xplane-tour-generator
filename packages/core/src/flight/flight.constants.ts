/**
 * Names and limits of the flight recorder and leg validation (plan,
 * section 11, "Flight Recorder" and "Leg completion validation"; M7).
 *
 * The thresholds are first values, to be tuned on recorded flights; the
 * recorded telemetry streams become test fixtures (section 11).
 */

/** Where the recorder is in a flight. */
export const RecorderState = {
  /** Not recording: parked, or recording switched off. */
  idle: 'idle',
  /** Moving on the ground before takeoff: a flight has begun. */
  taxiOut: 'taxi-out',
  airborne: 'airborne',
  /** On the ground after a landing, not yet stopped. */
  landingRoll: 'landing-roll',
} as const;
export type RecorderState = (typeof RecorderState)[keyof typeof RecorderState];

/** Why a recorded flight ended. */
export const FlightEndReason = {
  /** Stopped on the ground after landing: the normal end. */
  fullStop: 'full-stop',
  crashed: 'crashed',
  /** A new aircraft or airport was loaded, or recording was switched off. */
  aborted: 'aborted',
  /** X-Plane went away (quit, crash, link switched off). */
  disconnected: 'disconnected',
} as const;
export type FlightEndReason = (typeof FlightEndReason)[keyof typeof FlightEndReason];

/** Things noted during a flight (section 11: detected and reported). */
export const FlightEventKind = {
  takeoff: 'takeoff',
  touchdown: 'touchdown',
  pause: 'pause',
  timeAcceleration: 'time-acceleration',
  replay: 'replay',
  /** The position jumped further than the aircraft could fly: slew, map move, reposition. */
  teleport: 'teleport',
  /** One of X-Plane's own failures began (an add-on's own systems are not seen). */
  failure: 'failure',
  /** The flight went on from a saved situation (resumed-flight.ts). */
  resumed: 'resumed',
} as const;
export type FlightEventKind = (typeof FlightEventKind)[keyof typeof FlightEventKind];

/** What failed, as the badges group X-Plane's failures. */
export const FailureSystem = {
  engine: 'engine',
  engineFire: 'engine-fire',
  hydraulics: 'hydraulics',
  electrical: 'electrical',
  instruments: 'instruments',
  gear: 'gear',
} as const;
export type FailureSystem = (typeof FailureSystem)[keyof typeof FailureSystem];

/** X-Plane's failure_enum value of a failed system. */
export const FailedValue = 6;

/**
 * A landing's stars (plan, section 22, ideas from AiROGUIDE, item 5):
 * the most stars a sink rate gives, fpm or softer, the best first.
 * Helicopters set down slower.
 */
export const LandingStarSteps = {
  fixedWing: [
    { fpm: 60, stars: 5 },
    { fpm: 120, stars: 4 },
    { fpm: 240, stars: 3 },
    { fpm: 400, stars: 2 },
  ],
  helicopter: [
    { fpm: 30, stars: 5 },
    { fpm: 60, stars: 4 },
    { fpm: 120, stars: 3 },
    { fpm: 240, stars: 2 },
  ],
} as const;

/** G at touchdown caps the stars: harder than this, no more than so many. */
export const LandingGCaps = [
  { g: 2.5, stars: 2 },
  { g: 1.8, stars: 3 },
] as const;

export const LandingStarRange = { min: 1, max: 5 } as const;
/**
 * The telemetry fields of X-Plane's failures (the plugin's names), by
 * system. The engine ones are numbered from 0, like X-Plane's.
 */
export const FailureFields = {
  [FailureSystem.engine]: [
    'failEngine0',
    'failEngine1',
    'failEngine2',
    'failEngine3',
    'failEngine4',
    'failEngine5',
    'failEngine6',
    'failEngine7',
  ],
  [FailureSystem.engineFire]: [
    'fireEngine0',
    'fireEngine1',
    'fireEngine2',
    'fireEngine3',
    'fireEngine4',
    'fireEngine5',
    'fireEngine6',
    'fireEngine7',
  ],
  [FailureSystem.hydraulics]: ['failHydraulicPump', 'failHydraulicPump2', 'failHydraulicLeak'],
  [FailureSystem.electrical]: ['failElectricalBus', 'failElectricalBus2'],
  [FailureSystem.instruments]: [
    'failVacuum',
    'failVacuum2',
    'failPitot',
    'failStatic',
    'failAttitude',
    'failAirspeed',
    'failAltimeter',
    'failElectricGyro',
  ],
  [FailureSystem.gear]: [
    'failGearActuator',
    'failGearCollapse1',
    'failGearCollapse2',
    'failGearCollapse3',
  ],
} as const satisfies Record<FailureSystem, readonly string[]>;

export const RecorderLimit = {
  /** How often the UI hears about a flight under way (distance, time), ms. */
  progressIntervalMs: 5000,
  /** Ground speed that starts a flight from parked, knots. */
  taxiStartKnots: 3,
  /** …held this long, seconds (a nudge of the aircraft is not a flight). */
  taxiStartSeconds: 2,
  /** Off the ground this long is a takeoff (or a go-around after a touchdown), seconds. */
  liftoffSeconds: 2,
  /** Below this ground speed, the aircraft is stopped, knots. */
  stoppedKnots: 2,
  /** Stopped this long after landing ends the flight, seconds. */
  fullStopSeconds: 3,
  /** A taxi with no takeoff, parked this long, is dropped, seconds. */
  abandonTaxiSeconds: 600,
  /** One track point per this many seconds (and at every state change). */
  trackIntervalSeconds: 1,
  /** A flight keeps at most this many points (about 28 hours at 1 Hz). */
  maxTrackPoints: 100_000,
  /** Teleport test: a jump longer than allowed × this factor, plus the margin. */
  teleportFactor: 3,
  teleportMarginNm: 0.5,
  /** Speeds below this are taken as this, for the teleport test, knots. */
  teleportMinimumKnots: 60,
  /** Gaps longer than this (X-Plane loading, link lost) are not judged, seconds. */
  teleportMaxGapSeconds: 30,
  /** The highest G of a landing is looked for this long after the touchdown, seconds. */
  touchdownGSeconds: 2,
} as const;

/**
 * How close to the track of an interrupted flight a flight begins that
 * continues it from a saved situation. The first sample may come some
 * seconds after the situation's moment.
 */
export const ResumeLimit = {
  distanceNm: 2,
  altitudeFeet: 1000,
  headingDegrees: 60,
  /** Interrupted flights are looked for among this many of the latest. */
  searchFlights: 50,
} as const;

/** The flight file (`flights/<id>.json`). */
export const FlightFormat = {
  name: 'xtour-flight',
  version: 1,
  folder: 'flights',
  fileExtension: '.json',
  /** Remembers the tour being flown. */
  activeTourFile: 'active-tour.json',
  /** Results of stored flights that their tours have not taken yet. */
  pendingFile: 'pending-results.json',
} as const;

/** Fields of one track point, in the order of the stored tuple. */
export const TrackPointField = {
  secondsSinceStart: 0,
  latitude: 1,
  longitude: 2,
  altitudeFeet: 3,
  groundSpeedKnots: 4,
  headingTrue: 5,
  onGround: 6,
  /** Absent in flights recorded before Phase 3. */
  indicatedAirspeedKnots: 7,
} as const;

/** Decimals kept per stored value: about 1 m of position. */
export const TrackPrecision = { coordinate: 5, seconds: 1 } as const;

// ---------------------------------------------------------------------------
// Validation

/** An airport within this distance of the departure or the stop counts as it, NM. */
export const AirportMatchRadiusNm = 3;

export const ValidationRule = {
  departure: 'departure',
  destination: 'destination',
  fullStop: 'full-stop',
  legOrder: 'leg-order',
  teleport: 'teleport',
  pause: 'pause',
  timeAcceleration: 'time-acceleration',
  replay: 'replay',
  /** Continued from a saved situation; listed only when it was. */
  resumed: 'resumed',
  // Phase 3: checked only when the tour or the leg sets them.
  diversion: 'diversion',
  altitudeBand: 'altitude-band',
  speedLimit: 'speed-limit',
  departureWindow: 'departure-window',
  timeLimit: 'time-limit',
  touchdownRate: 'touchdown-rate',
  waypoints: 'waypoints',
  touchAndGo: 'touch-and-go',
  lowPass: 'low-pass',
  routeString: 'route-string',
  flightRules: 'flight-rules',
  validity: 'validity',
  allowedAircraft: 'allowed-aircraft',
  /** Clear customs: a border leg leaves from and lands at an airport of entry. */
  customs: 'customs',
  /** An IFR tour's leg with a planned route: its airway points passed in order. */
  ifrRoute: 'ifr-route',
  /** An IFR tour's leg with a planned route: its cruise level reached and held. */
  ifrLevel: 'ifr-level',
} as const;
export type ValidationRule = (typeof ValidationRule)[keyof typeof ValidationRule];

/** Leg rules (Phase 3): first values, to be tuned on recorded flights. */
export const RuleLimit = {
  /** Track closer than this to the leg's airports is climb or descent, not cruise, NM. */
  cruiseExcludeNm: 10,
  /** Slack on an altitude band, feet. */
  altitudeToleranceFeet: 200,
  /** An IFR route's point is passed within this distance (RNAV 5 and some), NM. */
  ifrRoutePointNm: 5,
  /** The planned IFR cruise level is held within this, feet (an altimetry error allowed). */
  ifrLevelToleranceFeet: 300,
  /** … for at least this long, seconds. */
  ifrLevelHoldSeconds: 120,
  /** Slack on a speed limit, knots. */
  speedToleranceKnots: 5,
  /** A rule is broken when the track stays outside it this long, seconds. */
  breakSeconds: 20,
  /** A waypoint without its own radius is passed within this distance, NM. */
  waypointRadiusNm: 2,
  /** A low pass: in the air within this distance of the airport, NM… */
  lowPassRadiusNm: 1,
  /** …and at most this high above its field, feet. */
  lowPassMaxHeightFeet: 500,
  /** The track segment shown for a touchdown: this long before it, seconds. */
  touchdownSegmentSeconds: 10,
} as const;

export const RuleOutcome = {
  pass: 'pass',
  fail: 'fail',
  /** Recorded and shown; does not fail the leg (MVP: pause, time acceleration). */
  noted: 'noted',
  notVerifiable: 'not-verifiable',
} as const;
export type RuleOutcome = (typeof RuleOutcome)[keyof typeof RuleOutcome];

export const LegOutcome = {
  completed: 'completed',
  /** Full stop at a listed alternate: completed, marked as a diversion. */
  diversion: 'diversion',
  failed: 'failed',
} as const;
export type LegOutcome = (typeof LegOutcome)[keyof typeof LegOutcome];

/** How a leg result is known (section 11, "Evidence levels"). */
export const Evidence = {
  /** The recorder captured the whole leg. */
  verified: 'verified',
  /** Matched to a logbook record (reserved: Logbook.txt import). */
  matched: 'matched',
  selfReported: 'self-reported',
} as const;
export type Evidence = (typeof Evidence)[keyof typeof Evidence];
