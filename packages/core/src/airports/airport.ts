/**
 * Airports as the application hands them out: to the UI, later the CLI and
 * the MCP server. The database (`@xtour/data`) fills them; nothing here
 * depends on where they came from.
 */

export interface AirportSummary {
  /** The apt.dat code: ICAO, or a local/FAA code, or an X-Plane id. */
  readonly ident: string;
  /** land | seaplane-base | heliport */
  readonly kind: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly icaoCode: string | null;
  readonly iataCode: string | null;
  /** ISO 3166-1 alpha-3 */
  readonly countryCode: string | null;
  readonly countryName: string | null;
  readonly city: string | null;
  readonly closed: boolean;
  /** Longest land or water runway; null when the airport has only helipads. */
  readonly longestRunwayMeters: number | null;
}

export interface RunwayDetail {
  /** land | water | helipad */
  readonly kind: string;
  readonly name: string;
  readonly lengthMeters: number;
  readonly widthMeters: number;
  /** asphalt, concrete, grass, dirt, gravel, lakebed, water, snow, transparent, unknown */
  readonly surface: string;
}

export interface FrequencyDetail {
  /** recorded, unicom, delivery, ground, tower, approach, departure */
  readonly kind: string;
  readonly megahertz: number;
  readonly name: string;
}

export interface AirportDetail extends AirportSummary {
  readonly elevationFeet: number;
  readonly faaCode: string | null;
  readonly localCode: string | null;
  readonly regionCode: string | null;
  readonly state: string | null;
  readonly runways: readonly RunwayDetail[];
  readonly frequencies: readonly FrequencyDetail[];
}

export const AirportDatabaseState = {
  /** No X-Plane folder known: nothing to import from. */
  unavailable: 'unavailable',
  importing: 'importing',
  ready: 'ready',
  failed: 'failed',
} as const;
export type AirportDatabaseState = (typeof AirportDatabaseState)[keyof typeof AirportDatabaseState];

export interface AirportDatabaseStatus {
  readonly state: AirportDatabaseState;
  readonly airportCount: number;
  /** The last refresh that finished (imported or found unchanged). */
  readonly lastRefresh: {
    readonly finishedAt: string;
    readonly milliseconds: number;
    /** Sources that were read again; the others were unchanged. */
    readonly importedSources: number;
  } | null;
  readonly error: string | null;
}
