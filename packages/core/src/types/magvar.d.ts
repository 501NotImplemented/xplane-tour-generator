/** Types for `magvar` (World Magnetic Model 2025), which ships none. */
declare module 'magvar' {
  /** Declination in degrees, east positive. `when`: a decimal year or a Date (UTC). */
  export function magvar(
    latitude: number,
    longitude: number,
    altitudeKm?: number,
    when?: number | Date,
  ): number;
  /** First decimal year of the model. */
  export const MODEL_EPOCH: number;
  /** The model is valid before this decimal year. */
  export const MODEL_VALID_UNTIL: number;
}
