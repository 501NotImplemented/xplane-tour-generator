/**
 * The datarefs the application reads, declared once (plan, section 26).
 *
 * Each entry records the simulator version it was verified on, against
 * `Resources/plugins/DataRefs.txt` of a real install. The C++ plugin keeps the
 * same names in `protocol.h`; a test compares them. Telemetry field names are
 * the keys of this registry, so a sample from the plugin is
 * `{ latitude, longitude, ... }`.
 */

export const DataRefVerifiedOn = '12.4.4';

export const DataRefType = {
  double: 'double',
  float: 'float',
  int: 'int',
  /** A byte array holding a zero-terminated string. */
  string: 'string',
} as const;
export type DataRefType = (typeof DataRefType)[keyof typeof DataRefType];

export interface DataRefDefinition {
  readonly name: string;
  readonly type: DataRefType;
  readonly unit: string;
}

export const TelemetryDataRefs = {
  latitude: { name: 'sim/flightmodel/position/latitude', type: 'double', unit: 'degrees' },
  longitude: { name: 'sim/flightmodel/position/longitude', type: 'double', unit: 'degrees' },
  elevationMeters: { name: 'sim/flightmodel/position/elevation', type: 'double', unit: 'm' },
  groundSpeedMetersPerSecond: {
    name: 'sim/flightmodel/position/groundspeed',
    type: 'float',
    unit: 'm/s',
  },
  trueHeadingDegrees: { name: 'sim/flightmodel/position/true_psi', type: 'float', unit: 'degrees' },
  verticalSpeedFeetPerMinute: {
    name: 'sim/flightmodel/position/vh_ind_fpm',
    type: 'float',
    unit: 'fpm',
  },
  onGroundAny: { name: 'sim/flightmodel/failures/onground_any', type: 'int', unit: 'boolean' },
  onGroundAll: { name: 'sim/flightmodel/failures/onground_all', type: 'int', unit: 'boolean' },
  paused: { name: 'sim/time/paused', type: 'int', unit: 'boolean' },
  simSpeed: { name: 'sim/time/sim_speed', type: 'int', unit: 'ratio' },
  inReplay: { name: 'sim/time/is_in_replay', type: 'int', unit: 'boolean' },
  // Protocol 2 (M6): what the flight recorder and its checks need (M7).
  indicatedAirspeedKnots: {
    name: 'sim/flightmodel/position/indicated_airspeed',
    type: 'float',
    unit: 'kias',
  },
  heightAglMeters: { name: 'sim/flightmodel/position/y_agl', type: 'float', unit: 'm' },
  zuluTimeSeconds: { name: 'sim/time/zulu_time_sec', type: 'float', unit: 's' },
  localDateDays: { name: 'sim/time/local_date_days', type: 'int', unit: 'days' },
  simSpeedActual: { name: 'sim/time/sim_speed_actual', type: 'float', unit: 'ratio' },
  groundSpeedMultiplier: { name: 'sim/time/ground_speed_flt', type: 'float', unit: 'ratio' },
  totalWeightKg: { name: 'sim/flightmodel/weight/m_total', type: 'float', unit: 'kg' },
} as const satisfies Record<string, DataRefDefinition>;

export type TelemetryField = keyof typeof TelemetryDataRefs;

/** The user's aircraft, read when it loads (protocol 2, M6). */
export const AircraftDataRefs = {
  icao: { name: 'sim/aircraft/view/acf_ICAO', type: 'string', unit: 'text' },
  tailNumber: { name: 'sim/aircraft/view/acf_tailnum', type: 'string', unit: 'text' },
  relativePath: { name: 'sim/aircraft/view/acf_relative_path', type: 'string', unit: 'path' },
  maxWeightKg: { name: 'sim/aircraft/weight/acf_m_max', type: 'float', unit: 'kg' },
} as const satisfies Record<string, DataRefDefinition>;

export type AircraftField = keyof typeof AircraftDataRefs;
