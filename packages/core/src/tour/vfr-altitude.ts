/**
 * A suggested VFR cruising altitude for a leg (plan, section 9, "Segment
 * description"): the semicircular rule by magnetic track, above both
 * airports and the ground on the way.
 *
 * ICAO's VFR cruising levels: a magnetic track of 000–179° flies odd
 * thousands plus 500 ft (3,500, 5,500…), 180–359° even thousands plus 500 ft
 * (4,500, 6,500…). The level chosen is the lowest such level at least
 * `VfrAltitude.clearanceFeet` above the higher of the two airports, at
 * least 1,000 ft above the highest ground under the leg when that is known
 * (terrain/route-strip.ts), and not below 3,500 ft.
 *
 * The ground is sampled, not surveyed: the suggestion is a start for
 * planning, to be checked on the chart.
 */
import { groundClearingFeet } from '../terrain/route-strip';

export const VfrAltitude = {
  /** Above the higher of the two airports. */
  clearanceFeet: 2000,
  /** The lowest semicircular level offered. */
  minimumFeet: 3500,
  /** Above this, VFR cruising usually ends (and oxygen rules start). */
  maximumFeet: 12_500,
} as const;

const Thousand = 1000;
const HalfThousand = 500;
const EastwardBelow = 180;
const FullTurn = 360;
const Parity = 2;

/** True when the magnetic track flies odd thousands plus 500 ft. */
export function fliesOddThousands(courseMagnetic: number): boolean {
  const track = ((courseMagnetic % FullTurn) + FullTurn) % FullTurn;
  return track < EastwardBelow;
}

/**
 * Feet MSL; undefined when neither airport's elevation is known, or when no
 * VFR level up to `VfrAltitude.maximumFeet` clears them.
 */
export function suggestedVfrAltitude(
  courseMagnetic: number,
  elevations: readonly (number | null | undefined)[],
  highestGroundFeet?: number,
): number | undefined {
  const known = elevations.filter((value): value is number => typeof value === 'number');
  if (known.length === 0) return undefined;
  const floor = Math.max(
    VfrAltitude.minimumFeet,
    Math.max(...known) + VfrAltitude.clearanceFeet,
    highestGroundFeet === undefined ? 0 : groundClearingFeet(highestGroundFeet),
  );
  const odd = fliesOddThousands(courseMagnetic);
  let thousands = Math.max(0, Math.floor((floor - HalfThousand) / Thousand));
  for (;;) {
    const level = thousands * Thousand + HalfThousand;
    if (level > VfrAltitude.maximumFeet) return undefined;
    if (level >= floor && (thousands % Parity === 1) === odd) return level;
    thousands += 1;
  }
}
