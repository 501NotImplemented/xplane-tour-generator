/**
 * A landing's stars, 1 to 5 (plan, section 22, ideas from AiROGUIDE, item
 * 5): from the sink rate at touchdown, capped by a hard G, one star off
 * per bounce; helicopters have their own sink rates. Only a flight the
 * recorder saw land (sink rate known, time not accelerated) has them.
 */
import { landingsOf, type LandingFacts } from '../badge/flight-facts';
import { AircraftClassId } from '../generator/generator.constants';
import { icaoTypeClass } from '../aircraft/icao-aircraft-types';
import {
  FlightEndReason,
  FlightEventKind,
  LandingGCaps,
  LandingStarRange,
  LandingStarSteps,
} from './flight.constants';
import type { FlightRecord } from './flight-types';

export function landingStars(landing: LandingFacts, helicopter: boolean): number | null {
  if (landing.sinkRateFpm === null) return null;
  const sink = Math.max(0, landing.sinkRateFpm);
  const steps = helicopter ? LandingStarSteps.helicopter : LandingStarSteps.fixedWing;
  let stars: number = steps.find((step) => sink <= step.fpm)?.stars ?? LandingStarRange.min;
  const g = landing.gForce ?? null;
  for (const cap of LandingGCaps) if (g !== null && g > cap.g) stars = Math.min(stars, cap.stars);
  return Math.max(LandingStarRange.min, stars - landing.bounces);
}

/** The stars of a flight's last landing; null when it has none to judge. */
export function flightLandingStars(record: FlightRecord): number | null {
  if (record.events.some((event) => event.kind === FlightEventKind.timeAcceleration)) return null;
  const last = landingsOf(record.events).at(-1);
  if (last === undefined) return null;
  if (record.endReason === FlightEndReason.crashed) return LandingStarRange.min;
  const icao = record.aircraft?.icao?.trim().toUpperCase();
  const helicopter =
    icao !== undefined && icao !== '' && icaoTypeClass(icao) === AircraftClassId.helicopter;
  return landingStars(last, helicopter);
}
