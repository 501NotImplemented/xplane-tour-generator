/**
 * Magnetic variation from the World Magnetic Model 2025 (plan, section 4),
 * through the `magvar` package (MIT; NOAA's coefficients, public domain).
 * Local: no data download, no network.
 *
 * The model is valid from 2025.0 to 2030.0. Dates outside are moved to the
 * nearest valid date rather than extrapolated; the next model (WMM2030)
 * replaces the package version before then.
 */
import { MODEL_EPOCH, MODEL_VALID_UNTIL, magvar } from 'magvar';
import type { GeoPoint } from './great-circle';

const FullTurn = 360;
/** A Julian year (365.25 days) in milliseconds. */
const MsPerYear = 31_557_600_000;
/** Stay just inside the model's last valid instant. */
const InsideValidity = 1e-6;

const modelYear = (at: Date): number => {
  const year = at.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  const decimal = year + (at.getTime() - start) / MsPerYear;
  return Math.min(Math.max(decimal, MODEL_EPOCH), MODEL_VALID_UNTIL - InsideValidity);
};

/** Variation in degrees, east positive (magnetic north east of true north). */
export function magneticVariation(point: GeoPoint, at: Date): number {
  return magvar(point.latitude, point.longitude, 0, modelYear(at));
}

/** A true course or bearing as a magnetic one: east variation is subtracted. */
export function toMagnetic(trueDegrees: number, variation: number): number {
  return (((trueDegrees - variation) % FullTurn) + FullTurn) % FullTurn;
}
