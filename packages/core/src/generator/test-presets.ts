/**
 * The three test tours of the MVP (plan, section 4, "Test tour presets"):
 * fixed region, constraints, seed and planned time, so they serve both as
 * demos and as reproducible regression cases.
 */
import { AircraftClassId, RouteTopology } from './generator.constants';
import { PreferredSource } from '../airports/ukrainian-airfields';
import type { GeneratorRequestInput } from './generator-types';

export const TestPresetId = {
  alaska: 'alaska',
  ukraine: 'ukraine',
  germany: 'germany',
} as const;
export type TestPresetId = (typeof TestPresetId)[keyof typeof TestPresetId];

export interface TestPreset {
  readonly id: TestPresetId;
  readonly request: GeneratorRequestInput;
  /** Real airspace is closed to civil traffic: fly it in the simulator only. */
  readonly simulationOnly: boolean;
  /** Airports to prefer as stops, when the source is set up (Phase 2). */
  readonly preferredSource?: PreferredSource;
}

export const TestPresets: readonly TestPreset[] = [
  {
    id: TestPresetId.alaska,
    // Sparse airfields, gravel strips, legs without alternates, and a short
    // January day (09:30 local at Merrill Field).
    request: {
      topology: RouteTopology.radialLoop,
      departure: 'PAMR',
      stops: 5,
      aircraftClass: AircraftClassId.lightPiston,
      countries: ['US'],
      seed: 'alaska',
      plannedAt: '2027-01-15T18:30:00.000Z',
    },
    simulationOnly: false,
  },
  {
    id: TestPresetId.ukraine,
    // An-2 chemical-work strips around Kyiv; closed airfields allowed.
    request: {
      topology: RouteTopology.radialLoop,
      departure: 'UKKK',
      stops: 5,
      aircraftClass: AircraftClassId.stol,
      countries: ['UA'],
      allowClosed: true,
      seed: 'ukraine',
      plannedAt: '2027-06-15T05:00:00.000Z',
    },
    simulationOnly: true,
    preferredSource: PreferredSource.ukrainianAirfields,
  },
  {
    id: TestPresetId.germany,
    // Hub avoidance: a light piston around Frankfurt never uses EDDF.
    request: {
      topology: RouteTopology.radialLoop,
      departure: 'EDFE',
      stops: 4,
      aircraftClass: AircraftClassId.lightPiston,
      seed: 'germany',
      plannedAt: '2027-06-15T07:00:00.000Z',
    },
    simulationOnly: false,
  },
];
