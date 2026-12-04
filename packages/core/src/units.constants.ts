/**
 * Unit conversions, defined once (plan, section 26). X-Plane reports SI units
 * (meters, meters per second); pilots read feet and knots.
 */
export const FeetPerMeter = 3.280839895;
export const KnotsPerMeterPerSecond = 1.943844492;

export function metersToFeet(meters: number): number {
  return meters * FeetPerMeter;
}

/** Units a length (a runway) can be shown in; the value is the unit's symbol in code. */
export const LengthUnit = { feet: 'ft', meters: 'm' } as const;
export type LengthUnit = (typeof LengthUnit)[keyof typeof LengthUnit];

/** A length in meters, in the given unit, rounded to a whole number. */
export function metersIn(meters: number, unit: LengthUnit): number {
  return Math.round(unit === LengthUnit.feet ? metersToFeet(meters) : meters);
}

/** A whole number of the given unit back to meters (rounded down, so "from N" keeps N). */
export function toMeters(length: number, unit: LengthUnit): number {
  return unit === LengthUnit.feet ? Math.floor(length / FeetPerMeter) : length;
}

export function metersPerSecondToKnots(metersPerSecond: number): number {
  return metersPerSecond * KnotsPerMeterPerSecond;
}
