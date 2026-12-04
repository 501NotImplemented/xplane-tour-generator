/**
 * When each leg is flown (plan, section 4: daylight). The first leg leaves
 * at the planned time; each next one after a turnaround. A VFR leg must
 * leave and arrive in civil daylight: if it cannot, it waits (in steps)
 * for the first departure that can, overnight if need be. When no such
 * departure exists within two nights (polar night, a leg longer than the
 * day), the leg keeps its time and is marked dark.
 */
import type { GeoPoint } from '../geo/great-circle';
import { isCivilDaylight } from '../geo/sun';
import { Schedule, type AircraftClass } from './generator.constants';

const MsPerMinute = 60_000;
const MinutesPerHour = 60;

export interface ScheduledLeg {
  readonly departAt: Date;
  readonly arriveAt: Date;
  readonly minutes: number;
  readonly dark: boolean;
}

export interface LegToSchedule {
  readonly from: GeoPoint;
  readonly to: GeoPoint;
  readonly distanceNm: number;
}

export function legMinutes(distanceNm: number, aircraft: AircraftClass): number {
  return Math.round(
    (distanceNm / aircraft.cruiseKts) * MinutesPerHour + Schedule.legOverheadMinutes,
  );
}

export function scheduleLegs(
  legs: readonly LegToSchedule[],
  aircraft: AircraftClass,
  start: Date,
): { legs: ScheduledLeg[]; days: number } {
  const scheduled: ScheduledLeg[] = [];
  let ready = start.getTime();
  let nightStops = 0;
  for (const [index, leg] of legs.entries()) {
    const minutes = legMinutes(leg.distanceNm, aircraft);
    const duration = minutes * MsPerMinute;
    let departAt = ready;
    let dark = false;
    if (aircraft.visualRules) {
      const found = firstDaylightDeparture(leg, ready, duration);
      if (found === undefined) dark = true;
      else departAt = found;
    }
    const waitedHours = (departAt - ready) / (MsPerMinute * MinutesPerHour);
    if (index > 0 && waitedHours >= Schedule.nightStopHours) nightStops += 1;
    const arriveAt = departAt + duration;
    scheduled.push({ departAt: new Date(departAt), arriveAt: new Date(arriveAt), minutes, dark });
    ready = arriveAt + Schedule.turnaroundMinutes * MsPerMinute;
  }
  return { legs: scheduled, days: nightStops + 1 };
}

function firstDaylightDeparture(
  leg: LegToSchedule,
  ready: number,
  duration: number,
): number | undefined {
  const step = Schedule.daylightStepMinutes * MsPerMinute;
  const last = ready + Schedule.daylightSearchHours * MinutesPerHour * MsPerMinute;
  for (let at = ready; at <= last; at += step) {
    if (
      isCivilDaylight(leg.from, new Date(at)) &&
      isCivilDaylight(leg.to, new Date(at + duration))
    ) {
      return at;
    }
  }
  return undefined;
}
