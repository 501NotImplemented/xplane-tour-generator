/**
 * The sights around the aircraft in flight (plan, section 22, ideas from
 * AiROGUIDE, item 1): for the companion, the nearest of the current leg's
 * sights with how far, which way on the clock, and how soon.
 */
import { greatCircleDistanceNm, initialCourseTrue, type GeoPoint } from '../geo/great-circle';
import type { Sight } from './leg-sights';
import { SightStars, SightsAround } from './sights.constants';

/** 0 to 3 stars: how well known a sight is. */
export type SightStarCount = 0 | 1 | 2 | 3;

export function sightStars(sitelinks: number): SightStarCount {
  return SightStars.find((step) => sitelinks >= step.sitelinks)?.stars ?? 0;
}

const FullTurn = 360;
const ClockHours = 12;
const DegreesPerHour = FullTurn / ClockHours;
const MinutesPerHour = 60;
const DistanceDecimals = 10;

/** Where the aircraft is and where it goes. */
export interface AircraftPosition extends GeoPoint {
  /** Above sea level, ft; absent: not known. */
  readonly altitudeFeet?: number;
  readonly headingTrue: number;
  readonly groundSpeedKnots: number;
}

/** A sight as seen from the aircraft. */
export interface SightAround extends Pick<Sight, 'kind' | 'size'> {
  /** How to tell it from the air, in the UI's words; absent: not worded yet. */
  readonly look?: string;
  readonly id: string;
  readonly name: string;
  readonly stars: SightStarCount;
  /** NM, one decimal. */
  readonly distanceNm: number;
  /** 12 dead ahead, 3 to the right, 6 behind, 9 to the left. */
  readonly clock: number;
  /** Degrees from the nose, clockwise (0 to 359): for an arrow. */
  readonly relativeBearing: number;
  /** Minutes to reach it when ahead and moving; null otherwise. */
  readonly minutes: number | null;
  /** The aircraft is over it. */
  readonly over: boolean;
}

/** The clock position of a bearing seen from a heading: 1 to 12. */
export function clockPosition(relativeBearing: number): number {
  const hour = Math.round(relativeBearing / DegreesPerHour) % ClockHours;
  return hour === 0 ? ClockHours : hour;
}

/** The sights near the aircraft, the nearest first. */
export function sightsAround(sights: readonly Sight[], position: AircraftPosition): SightAround[] {
  return sights
    .map((sight) => {
      const distanceNm = greatCircleDistanceNm(position, sight);
      const relative =
        (((initialCourseTrue(position, sight) - position.headingTrue) % FullTurn) + FullTurn) %
        FullTurn;
      const clock = clockPosition(relative);
      const ahead =
        clock >= ClockHours - SightsAround.aheadClockSpan || clock <= SightsAround.aheadClockSpan;
      const moving = position.groundSpeedKnots >= SightsAround.minGroundSpeedKnots;
      return {
        id: sight.id,
        name: sight.name,
        kind: sight.kind,
        ...(sight.size === undefined ? {} : { size: sight.size }),
        stars: sightStars(sight.sitelinks),
        distanceNm: Math.round(distanceNm * DistanceDecimals) / DistanceDecimals,
        clock,
        relativeBearing: Math.round(relative) % FullTurn,
        minutes:
          ahead && moving
            ? Math.round((distanceNm / position.groundSpeedKnots) * MinutesPerHour)
            : null,
        over: distanceNm <= SightsAround.overNm,
      };
    })
    .filter((sight) => sight.distanceNm <= SightsAround.radiusNm)
    .sort((a, b) => a.distanceNm - b.distanceNm)
    .slice(0, SightsAround.count);
}
