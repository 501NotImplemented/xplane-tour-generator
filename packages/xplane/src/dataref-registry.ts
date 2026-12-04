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

export const DataRefType = { double: 'double', float: 'float', int: 'int' } as const;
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
} as const satisfies Record<string, DataRefDefinition>;

export type TelemetryField = keyof typeof TelemetryDataRefs;
