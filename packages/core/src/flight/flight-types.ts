/**
 * A recorded flight and what validation says about it (M7).
 *
 * The track is stored as tuples (see TrackPointField) at one point per
 * second: a two-hour flight is a few hundred kilobytes.
 */
import type { XPlaneAircraft } from '../api.constants';
import type {
  Evidence,
  FlightEndReason,
  FailureFields,
  FailureSystem,
  FlightEventKind,
  FlightFormat,
  LegOutcome,
  RecorderState,
  RuleOutcome,
  ValidationRule,
} from './flight.constants';

/** One telemetry sample, as the recorder reads it (from the plugin's telemetry). */
export interface FlightSample {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevationMeters: number;
  readonly groundSpeedMetersPerSecond: number;
  readonly trueHeadingDegrees: number;
  readonly indicatedAirspeedKnots: number;
  readonly onGroundAny: number;
  readonly paused: number;
  readonly simSpeed: number;
  readonly simSpeedActual: number;
  readonly groundSpeedMultiplier: number;
  readonly inReplay: number;
  // Absent from an older plugin: the badges' facts (landing, sun, weather).
  readonly verticalSpeedFeetPerMinute?: number | undefined;
  readonly verticalG?: number | undefined;
  readonly sunPitchDegrees?: number | undefined;
  /** Where the wind blows from, degrees true. */
  readonly windDirectionDegrees?: number | undefined;
  readonly windSpeedMetersPerSecond?: number | undefined;
  readonly temperatureCelsius?: number | undefined;
  readonly visibilityStatuteMiles?: number | undefined;
  readonly precipitationRatio?: number | undefined;
  readonly gearHandleDown?: number | undefined;
}

/** A telemetry field of one of X-Plane's failures (FailureFields). */
export type FailureField = (typeof FailureFields)[FailureSystem][number];
/** A sample with X-Plane's failures, failure_enum each (6: failed). */
export type FlightSampleWithFailures = FlightSample &
  Partial<Readonly<Record<FailureField, number | undefined>>>;

/**
 * [seconds since start, latitude, longitude, altitude ft, ground speed kt,
 * true heading, on ground 0|1, indicated airspeed kt (since Phase 3)]
 */
export type TrackPoint = readonly [number, number, number, number, number, number, number, number?];

export interface FlightEvent {
  readonly kind: FlightEventKind;
  /** Seconds since the flight started. */
  readonly at: number;
  /** Seconds it lasted (pause, time acceleration, replay). */
  readonly seconds?: number;
  /** Time acceleration: the highest rate seen. */
  readonly rate?: number;
  /** Teleport: how far the position jumped, NM. */
  readonly distanceNm?: number;
  /** Touchdown: sink rate just before it, feet per minute (positive down). */
  readonly sinkRateFpm?: number;
  /** Touchdown: the highest G in the two seconds after it. */
  readonly gForce?: number;
  /** Touchdown: the wind across and along the aircraft's heading, knots (along: + headwind). */
  readonly crosswindKnots?: number;
  readonly headwindKnots?: number;
  /** Touchdown and take-off: the sun's height at the sim's time, degrees. */
  readonly sunPitchDegrees?: number;
  /** Touchdown and take-off: the air temperature outside, °C. */
  readonly temperatureC?: number;
  /** Touchdown: the reported visibility, statute miles, and rain on the aircraft (0-1). */
  readonly visibilitySm?: number;
  readonly precipitation?: number;
  /** Touchdown: the gear handle was down (aircraft whose gear retracts). */
  readonly gearDown?: boolean;
  /** Failure: what failed; for an engine, which one (from 0). */
  readonly system?: FailureSystem;
  readonly engine?: number;
  /** Failure: it began in the air. */
  readonly airborne?: boolean;
  readonly latitude?: number;
  readonly longitude?: number;
}

export interface FlightPlace {
  readonly latitude: number;
  readonly longitude: number;
  /** Nearest airport in the database within the match radius, when known. */
  readonly ident: string | null;
  readonly name: string | null;
}

/** A part of the track, by seconds since the flight started. */
export interface TrackSegment {
  readonly fromSeconds: number;
  readonly toSeconds: number;
}

export interface RuleResult {
  readonly rule: ValidationRule;
  readonly outcome: RuleOutcome;
  /** Ident, count or distance the rule is about; shown with the result. */
  readonly detail: string | null;
  /** Where the track broke the rule (Phase 3 rules). */
  readonly segment?: TrackSegment;
}

/** A flight checked against one leg of a tour. */
export interface LegValidation {
  readonly tourId: string;
  readonly tourName: string;
  readonly legIndex: number;
  readonly from: string;
  readonly to: string;
  readonly outcome: LegOutcome;
  readonly diversionTo: string | null;
  readonly rules: readonly RuleResult[];
}

export interface FlightRecord {
  readonly format: typeof FlightFormat.name;
  readonly formatVersion: typeof FlightFormat.version;
  readonly id: string;
  /** ISO 8601, wall clock. */
  readonly startedAt: string;
  readonly endedAt: string;
  readonly endReason: FlightEndReason;
  /** The recorder first saw the aircraft in the air: no departure. */
  readonly startedAirborne: boolean;
  readonly aircraft: XPlaneAircraft | null;
  readonly departure: FlightPlace;
  /** Where the flight ended on the ground; null when it did not land. */
  readonly arrival: FlightPlace | null;
  readonly takeoffs: number;
  readonly touchdowns: number;
  readonly airborneSeconds: number;
  /** Along the track, NM. */
  readonly distanceNm: number;
  readonly maxAltitudeFeet: number;
  readonly events: readonly FlightEvent[];
  readonly track: readonly TrackPoint[];
  /** Against the active tour, when the flight matched one of its legs. */
  readonly validation: LegValidation | null;
  readonly application: string;
}

/** The short form the flight list shows. */
export interface FlightSummary {
  readonly id: string;
  /** The last landing's stars, 1 to 5; absent or null: none to judge. */
  readonly landingStars?: number | null;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly endReason: FlightEndReason;
  readonly aircraft: string | null;
  readonly departure: string | null;
  readonly arrival: string | null;
  readonly distanceNm: number;
  readonly airborneSeconds: number;
  readonly validation: Pick<
    LegValidation,
    'tourId' | 'tourName' | 'legIndex' | 'from' | 'to' | 'outcome' | 'diversionTo'
  > | null;
}

/** What the recorder is doing, as the UI shows it. */
export interface RecorderStatus {
  readonly enabled: boolean;
  readonly state: RecorderState;
  readonly activeTourId: string | null;
  /** The active tour is flown by its author as a test: results apart from its progress. */
  readonly testFly: boolean;
  /** The flight being recorded. */
  readonly current: {
    readonly startedAt: string;
    readonly airborneSeconds: number;
    readonly distanceNm: number;
    /** The departure airport, null when none is near or the flight began in the air. */
    readonly departure: string | null;
    readonly startedAirborne: boolean;
  } | null;
  readonly lastFlight: FlightSummary | null;
}

/** A leg's result in the tour's progress. */
export interface LegProgress {
  readonly index: number;
  /** The leg's airports when it was flown: an edit that changes them drops the result. */
  readonly from: string;
  readonly to: string;
  readonly outcome: LegOutcome;
  readonly evidence: Evidence;
  readonly diversionTo: string | null;
  readonly flightId: string | null;
  readonly at: string;
}
