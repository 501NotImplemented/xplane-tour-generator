/**
 * Provenance of every API result (plan, section 23.1): where the data comes
 * from and whether it was read from a source or calculated, so a model or
 * a person can cite it and has no gap to fill.
 */
import { GeneratorMethod, SourceName } from './api.constants';

export const ProvenanceKind = {
  /** Read from a data source as it is. */
  sourced: 'sourced',
  /** Worked out by the application from sourced data. */
  calculated: 'calculated',
} as const;
export type ProvenanceKind = (typeof ProvenanceKind)[keyof typeof ProvenanceKind];

export interface Provenance {
  readonly kind: ProvenanceKind;
  readonly sources: readonly string[];
  /** How a calculated result was made. */
  readonly method?: string;
  /** When the result was made, ISO 8601 UTC. */
  readonly at: string;
}

function airportSources(ourAirportsSnapshot: string | null): string[] {
  return [
    SourceName.aptDat,
    ourAirportsSnapshot === null
      ? SourceName.ourAirports
      : `${SourceName.ourAirports}, snapshot of ${ourAirportsSnapshot}`,
  ];
}

export function sourcedAirports(ourAirportsSnapshot: string | null, at: Date): Provenance {
  return {
    kind: ProvenanceKind.sourced,
    sources: airportSources(ourAirportsSnapshot),
    at: at.toISOString(),
  };
}

export function calculatedRoutes(ourAirportsSnapshot: string | null, at: Date): Provenance {
  return {
    kind: ProvenanceKind.calculated,
    sources: [
      ...airportSources(ourAirportsSnapshot),
      SourceName.magneticModel,
      SourceName.generator,
    ],
    method: GeneratorMethod,
    at: at.toISOString(),
  };
}
