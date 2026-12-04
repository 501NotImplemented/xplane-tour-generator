/**
 * Where the sun stands, for the daylight check of VFR legs (plan, section 4:
 * "Daylight and magnetic variation"). The low-precision solar coordinates of
 * the Astronomical Almanac: about 0.01° until 2050, far more than a
 * ten-minute schedule needs. No data, no network.
 *
 * Civil twilight ends when the sun is 6° below the horizon: VFR flying
 * (and this check) uses civil dawn to civil dusk.
 */
import type { GeoPoint } from './great-circle';

const MsPerDay = 86_400_000;
const JulianDayAtUnixEpoch = 2_440_587.5;
const JulianDayJ2000 = 2_451_545;
const HalfTurn = 180;
const Degree = Math.PI / HalfTurn;
const FullTurn = 360;

const MeanLongitude = { at2000: 280.46, perDay: 0.985_647_4 } as const;
const MeanAnomaly = { at2000: 357.528, perDay: 0.985_600_3 } as const;
const Equation = { first: 1.915, second: 0.02 } as const;
const Obliquity = { at2000: 23.439, perDay: -0.000_000_4 } as const;
const SiderealTime = { at2000: 280.460_618_37, perDay: 360.985_647_366_29 } as const;

/** Civil twilight: the sun this far below the horizon. */
export const CivilTwilightDegrees = -6;

const normalize = (degrees: number): number => ((degrees % FullTurn) + FullTurn) % FullTurn;

/** Elevation of the sun's centre above the horizon, in degrees. */
export function solarElevationDegrees(point: GeoPoint, at: Date): number {
  const days = at.getTime() / MsPerDay + JulianDayAtUnixEpoch - JulianDayJ2000;
  const meanLongitude = normalize(MeanLongitude.at2000 + MeanLongitude.perDay * days);
  const anomaly = normalize(MeanAnomaly.at2000 + MeanAnomaly.perDay * days) * Degree;
  const eclipticLongitude =
    (meanLongitude +
      Equation.first * Math.sin(anomaly) +
      Equation.second * Math.sin(anomaly + anomaly)) *
    Degree;
  const obliquity = (Obliquity.at2000 + Obliquity.perDay * days) * Degree;
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const siderealDegrees = normalize(SiderealTime.at2000 + SiderealTime.perDay * days);
  const hourAngle = (siderealDegrees + point.longitude) * Degree - rightAscension;
  const latitude = point.latitude * Degree;
  return (
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
    ) / Degree
  );
}

/** Between civil dawn and civil dusk. */
export function isCivilDaylight(point: GeoPoint, at: Date): boolean {
  return solarElevationDegrees(point, at) > CivilTwilightDegrees;
}
