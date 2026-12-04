/**
 * "Fly this leg" (M8): the description of a new flight that X-Plane's
 * XPLMInitFlight takes (X-Plane 12.4+, developer.x-plane.com, "Flight
 * Initialization API"): the aircraft, where it starts, the time and the
 * weather. The plugin passes the JSON on unchanged.
 */

/** XPLMInitFlight came with X-Plane 12.4 (XPLMGetVersions: 12400 and up). */
export const InitFlightMinXPlaneVersion = 12400;

/** A ramp start (apt.dat row 1300) of an airport. */
export interface RampStart {
  readonly name: string;
  /** gate | hangar | tie_down | misc */
  readonly type: string;
  /** "jets|turboprops|props", or "all". */
  readonly aircraftTypes: string;
}

/** Where a flight can start at one airport: its ramps and its runway ends. */
export interface AirportStarts {
  readonly ident: string;
  readonly ramps: readonly RampStart[];
  /** Runway end numbers ("04", "22L"), longest runway first; no helipads. */
  readonly runways: readonly string[];
}

export const FlightStartKind = { ramp: 'ramp', runway: 'runway' } as const;
export type FlightStartKind = (typeof FlightStartKind)[keyof typeof FlightStartKind];

export interface FlightStart {
  readonly kind: FlightStartKind;
  /** The ramp's name, or the runway end's number. */
  readonly name: string;
}

export const FlightTimeKind = {
  /** The leg's planned departure (UTC). */
  planned: 'planned',
  /** The computer's clock. */
  now: 'now',
} as const;
export type FlightTimeKind = (typeof FlightTimeKind)[keyof typeof FlightTimeKind];

/** XPLMInitResult, by value. */
export const InitFlightOutcome = {
  success: 'success',
  invalid: 'invalid',
  missingAircraft: 'missing-aircraft',
  missingLivery: 'missing-livery',
  missingAirport: 'missing-airport',
  missingRamp: 'missing-ramp',
  missingRunway: 'missing-runway',
  unknown: 'unknown',
} as const;
export type InitFlightOutcome = (typeof InitFlightOutcome)[keyof typeof InitFlightOutcome];

const OutcomeByCode: readonly InitFlightOutcome[] = [
  InitFlightOutcome.success,
  InitFlightOutcome.invalid,
  InitFlightOutcome.missingAircraft,
  InitFlightOutcome.missingLivery,
  InitFlightOutcome.missingAirport,
  InitFlightOutcome.missingRamp,
  InitFlightOutcome.missingRunway,
];

export function initFlightOutcome(code: number): InitFlightOutcome {
  return OutcomeByCode[code] ?? InitFlightOutcome.unknown;
}

/** Maximum weights (kg) that set which ramps suit an aircraft. */
const AircraftWeightKg = { light: 5700, turboprop: 40000 } as const;

const RampPreference: Readonly<Record<string, readonly string[]>> = {
  props: ['tie_down', 'hangar', 'misc', 'gate'],
  turboprops: ['misc', 'tie_down', 'gate', 'hangar'],
  jets: ['gate', 'misc', 'tie_down', 'hangar'],
};

/** Which ramp aircraft type the aircraft is: props, turboprops or jets. */
export function rampAircraftType(maxWeightKg: number | null): string {
  if (maxWeightKg === null || maxWeightKg <= 0 || maxWeightKg <= AircraftWeightKg.light) {
    return 'props';
  }
  return maxWeightKg <= AircraftWeightKg.turboprop ? 'turboprops' : 'jets';
}

function suits(ramp: RampStart, aircraftType: string): boolean {
  return ramp.aircraftTypes === 'all' || ramp.aircraftTypes.split('|').includes(aircraftType);
}

/**
 * The start chosen when the user does not choose: a ramp that suits the
 * aircraft (a tie-down for a light aircraft, a gate for a jet), else any
 * ramp, else the longest runway's first end. None when the airport has
 * neither (a heliport).
 */
export function defaultStart(
  starts: AirportStarts,
  maxWeightKg: number | null,
): FlightStart | undefined {
  const aircraftType = rampAircraftType(maxWeightKg);
  const order = RampPreference[aircraftType] ?? [];
  const rank = (ramp: RampStart): number => {
    const index = order.indexOf(ramp.type);
    return index < 0 ? order.length : index;
  };
  const suitable = starts.ramps.filter((ramp) => suits(ramp, aircraftType));
  const candidates = suitable.length > 0 ? suitable : starts.ramps;
  const ramp = [...candidates].sort((a, b) => rank(a) - rank(b))[0];
  if (ramp !== undefined) return { kind: FlightStartKind.ramp, name: ramp.name };
  const runway = starts.runways[0];
  return runway === undefined ? undefined : { kind: FlightStartKind.runway, name: runway };
}

const MsPerDay = 86_400_000;
const MsPerHour = 3_600_000;
const HourDecimals = 100;

/** Day of the year in UTC, 0 for 1 January, as XPLMInitFlight counts it. */
export function utcDayOfYear(at: Date): number {
  return Math.floor((at.getTime() - Date.UTC(at.getUTCFullYear(), 0, 1)) / MsPerDay);
}

export interface InitFlightInput {
  /** The .acf, relative to the X-Plane folder. */
  readonly aircraftPath: string;
  readonly airport: string;
  readonly start: FlightStart;
  /** A UTC time, or null for the computer's clock. */
  readonly at: Date | null;
}

/** The JSON object XPLMInitFlight takes; real weather, engines as X-Plane chooses. */
export function initFlightSpec(input: InitFlightInput): Record<string, unknown> {
  const start =
    input.start.kind === FlightStartKind.ramp
      ? { ramp_start: { airport_id: input.airport, ramp: input.start.name } }
      : { runway_start: { airport_id: input.airport, runway: input.start.name } };
  const time =
    input.at === null
      ? { use_system_time: true }
      : {
          gmt_time: {
            day_of_year: utcDayOfYear(input.at),
            time_in_24_hours:
              Math.round(
                ((input.at.getTime() -
                  Date.UTC(
                    input.at.getUTCFullYear(),
                    input.at.getUTCMonth(),
                    input.at.getUTCDate(),
                  )) /
                  MsPerHour) *
                  HourDecimals,
              ) / HourDecimals,
          },
        };
  return {
    aircraft: { path: input.aircraftPath.replaceAll('\\', '/') },
    ...start,
    ...time,
    weather: 'use_real_weather',
  };
}
