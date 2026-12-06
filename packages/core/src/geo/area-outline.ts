/**
 * The outline of a country or region (plan, M2: an area limit drawn on the
 * map), from Natural Earth (data/areas in the repository).
 */

/** ISO 3166-1 alpha-2 ("UA") or ISO 3166-2 ("UA-46", "GB-ENG"). */
export const AreaCodePattern = /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/;

export interface AreaOutline {
  readonly code: string;
  /** Natural Earth's English name. */
  readonly name: string;
  /** GeoJSON MultiPolygon coordinates: [longitude, latitude]. */
  readonly polygons: readonly (readonly (readonly (readonly [number, number])[])[])[];
}
