/**
 * Airport search filters, shared by the server, the UI and later the map
 * (M2) and the generator (M3). Every filter narrows the result; one left out
 * does not filter. Filters work with search words or without them.
 */
import { ApiPath } from '../api.constants';

export interface AirportSearchFilters {
  /** apt.dat kinds: land, seaplane-base, heliport. */
  readonly kinds?: readonly string[];
  /**
   * Runway surfaces (asphalt, concrete, grass, ...). With `minRunwayMeters`,
   * one runway must have both: such a surface and such a length.
   */
  readonly surfaces?: readonly string[];
  /** Length of the longest fitting land or water runway, in meters. */
  readonly minRunwayMeters?: number;
  /** ISO 3166-1 alpha-2 codes. */
  readonly countries?: readonly string[];
  /** OurAirports types: large_airport, medium_airport, small_airport, ... */
  readonly types?: readonly string[];
  readonly openOnly?: boolean;
  readonly installedOnly?: boolean;
  /** Airports whose scenery waits in a scenery folder, not installed. */
  readonly toInstallOnly?: boolean;
  readonly scheduledOnly?: boolean;
}

/** Query string names of the search endpoint. Lists are comma-separated. */
export const AirportSearchParam = {
  query: 'q',
  limit: 'limit',
  kinds: 'kind',
  surfaces: 'surface',
  minRunwayMeters: 'minRunway',
  countries: 'country',
  types: 'type',
  openOnly: 'open',
  installedOnly: 'installed',
  toInstallOnly: 'toInstall',
  scheduledOnly: 'scheduled',
} as const;

/** Surfaces grouped as the UI offers them. */
export const SurfaceGroup = {
  paved: ['asphalt', 'concrete'],
  unpaved: ['grass', 'dirt', 'gravel', 'lakebed', 'snow'],
  water: ['water'],
} as const satisfies Record<string, readonly string[]>;
export type SurfaceGroup = keyof typeof SurfaceGroup;

/** True when at least one filter narrows the result. */
export function hasActiveFilters(filters: AirportSearchFilters): boolean {
  return (
    (filters.kinds?.length ?? 0) > 0 ||
    (filters.surfaces?.length ?? 0) > 0 ||
    (filters.countries?.length ?? 0) > 0 ||
    (filters.types?.length ?? 0) > 0 ||
    (filters.minRunwayMeters ?? 0) > 0 ||
    filters.openOnly === true ||
    filters.installedOnly === true ||
    filters.toInstallOnly === true ||
    filters.scheduledOnly === true
  );
}

/**
 * One airport on the map, kept short because the map loads every airport
 * at once: [ident, longitude, latitude, kind, flags, longest runway in
 * meters or null, OurAirports type or null]. Names come with the details.
 */
export type AirportMapPoint = readonly [
  ident: string,
  longitude: number,
  latitude: number,
  kind: string,
  flags: number,
  longestRunwayMeters: number | null,
  airportType: string | null,
];

/** Bits of AirportMapPoint's flags. */
export const AirportMapFlag = {
  closed: 1,
  installed: 2,
  scheduled: 4,
  gateway3d: 8,
  /** Its scenery waits in a scenery folder, not installed. */
  toInstall: 16,
  /** X-Plane does not have it until that scenery is installed. */
  notInXPlane: 32,
} as const;

/** The map endpoint's address for these filters. */
export function airportMapUrl(filters: AirportSearchFilters = {}): string {
  const search = airportSearchUrl('', filters);
  return ApiPath.airportMap + search.slice(search.indexOf('?'));
}

/** The search endpoint's address for these words and filters. */
export function airportSearchUrl(
  query: string,
  filters: AirportSearchFilters = {},
  limit?: number,
): string {
  const params = new URLSearchParams({ [AirportSearchParam.query]: query });
  const list = (name: string, values: readonly string[] | undefined) => {
    if (values && values.length > 0) params.set(name, values.join(','));
  };
  list(AirportSearchParam.kinds, filters.kinds);
  list(AirportSearchParam.surfaces, filters.surfaces);
  list(AirportSearchParam.countries, filters.countries);
  list(AirportSearchParam.types, filters.types);
  if ((filters.minRunwayMeters ?? 0) > 0) {
    params.set(AirportSearchParam.minRunwayMeters, String(filters.minRunwayMeters));
  }
  if (filters.openOnly) params.set(AirportSearchParam.openOnly, '1');
  if (filters.installedOnly) params.set(AirportSearchParam.installedOnly, '1');
  if (filters.toInstallOnly) params.set(AirportSearchParam.toInstallOnly, '1');
  if (filters.scheduledOnly) params.set(AirportSearchParam.scheduledOnly, '1');
  if (limit !== undefined) params.set(AirportSearchParam.limit, String(limit));
  return `${ApiPath.airportSearch}?${params.toString()}`;
}
