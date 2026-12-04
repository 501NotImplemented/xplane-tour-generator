/**
 * Unit conversions, defined once (plan, section 26). X-Plane reports SI units
 * (meters, meters per second); pilots read feet and knots.
 */
export const FeetPerMeter = 3.280839895;
export const KnotsPerMeterPerSecond = 1.943844492;

export function metersToFeet(meters: number): number {
  return meters * FeetPerMeter;
}

export function metersPerSecondToKnots(metersPerSecond: number): number {
  return metersPerSecond * KnotsPerMeterPerSecond;
}
