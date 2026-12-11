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
  /** Added later: an older plugin leaves it out, so it may be missing. */
  readonly optional?: true;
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
  // Badges (still protocol 3, optional): G, the sun, the weather at the aircraft, the gear handle.
  verticalG: { name: 'sim/flightmodel/forces/g_nrml', type: 'float', unit: 'Gs', optional: true },
  sunPitchDegrees: {
    name: 'sim/graphics/scenery/sun_pitch_degrees',
    type: 'float',
    unit: 'degrees',
    optional: true,
  },
  windDirectionDegrees: {
    name: 'sim/weather/aircraft/wind_now_direction_degt',
    type: 'float',
    unit: 'degrees',
    optional: true,
  },
  windSpeedMetersPerSecond: {
    name: 'sim/weather/aircraft/wind_now_speed_msc',
    type: 'float',
    unit: 'm/s',
    optional: true,
  },
  temperatureCelsius: {
    name: 'sim/weather/aircraft/temperature_ambient_deg_c',
    type: 'float',
    unit: 'degreesC',
    optional: true,
  },
  visibilityStatuteMiles: {
    name: 'sim/weather/aircraft/visibility_reported_sm',
    type: 'float',
    unit: 'statute_miles',
    optional: true,
  },
  precipitationRatio: {
    name: 'sim/weather/aircraft/precipitation_on_aircraft_ratio',
    type: 'float',
    unit: 'ratio',
    optional: true,
  },
  gearHandleDown: {
    name: 'sim/cockpit2/controls/gear_handle_down',
    type: 'int',
    unit: 'boolean',
    optional: true,
  },
  // X-Plane's own failures (failure_enum, 6 = failed); an add-on's systems are not seen.
  failEngine0: {
    name: 'sim/operation/failures/rel_engfai0',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine1: {
    name: 'sim/operation/failures/rel_engfai1',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine2: {
    name: 'sim/operation/failures/rel_engfai2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine3: {
    name: 'sim/operation/failures/rel_engfai3',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine4: {
    name: 'sim/operation/failures/rel_engfai4',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine5: {
    name: 'sim/operation/failures/rel_engfai5',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine6: {
    name: 'sim/operation/failures/rel_engfai6',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failEngine7: {
    name: 'sim/operation/failures/rel_engfai7',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine0: {
    name: 'sim/operation/failures/rel_engfir0',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine1: {
    name: 'sim/operation/failures/rel_engfir1',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine2: {
    name: 'sim/operation/failures/rel_engfir2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine3: {
    name: 'sim/operation/failures/rel_engfir3',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine4: {
    name: 'sim/operation/failures/rel_engfir4',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine5: {
    name: 'sim/operation/failures/rel_engfir5',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine6: {
    name: 'sim/operation/failures/rel_engfir6',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  fireEngine7: {
    name: 'sim/operation/failures/rel_engfir7',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failHydraulicPump: {
    name: 'sim/operation/failures/rel_hydpmp',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failHydraulicPump2: {
    name: 'sim/operation/failures/rel_hydpmp2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failHydraulicLeak: {
    name: 'sim/operation/failures/rel_hydleak',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failElectricalBus: {
    name: 'sim/operation/failures/rel_esys',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failElectricalBus2: {
    name: 'sim/operation/failures/rel_esys2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failVacuum: {
    name: 'sim/operation/failures/rel_vacuum',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failVacuum2: {
    name: 'sim/operation/failures/rel_vacuum2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failPitot: {
    name: 'sim/operation/failures/rel_pitot',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failStatic: {
    name: 'sim/operation/failures/rel_static',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failAttitude: {
    name: 'sim/operation/failures/rel_ss_ahz',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failAirspeed: {
    name: 'sim/operation/failures/rel_ss_asi',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failAltimeter: {
    name: 'sim/operation/failures/rel_ss_alt',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failElectricGyro: {
    name: 'sim/operation/failures/rel_elec_gyr',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failGearActuator: {
    name: 'sim/operation/failures/rel_gear_act',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failGearCollapse1: {
    name: 'sim/operation/failures/rel_collapse1',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failGearCollapse2: {
    name: 'sim/operation/failures/rel_collapse2',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
  failGearCollapse3: {
    name: 'sim/operation/failures/rel_collapse3',
    type: 'int',
    unit: 'failure_enum',
    optional: true,
  },
} as const satisfies Record<string, DataRefDefinition>;

export type TelemetryField = keyof typeof TelemetryDataRefs;
/** Telemetry fields an older plugin leaves out. */
export type OptionalTelemetryField = {
  [K in TelemetryField]: (typeof TelemetryDataRefs)[K] extends { readonly optional: true }
    ? K
    : never;
}[TelemetryField];

/** The user's aircraft, read when it loads (protocol 2, M6). */
export const AircraftDataRefs = {
  icao: { name: 'sim/aircraft/view/acf_ICAO', type: 'string', unit: 'text' },
  tailNumber: { name: 'sim/aircraft/view/acf_tailnum', type: 'string', unit: 'text' },
  relativePath: { name: 'sim/aircraft/view/acf_relative_path', type: 'string', unit: 'path' },
  maxWeightKg: { name: 'sim/aircraft/weight/acf_m_max', type: 'float', unit: 'kg' },
  engines: {
    name: 'sim/aircraft/engine/acf_num_engines',
    type: 'int',
    unit: 'count',
    optional: true,
  },
  retractableGear: {
    name: 'sim/aircraft/gear/acf_gear_retract',
    type: 'int',
    unit: 'boolean',
    optional: true,
  },
} as const satisfies Record<string, DataRefDefinition>;

export type AircraftField = keyof typeof AircraftDataRefs;
