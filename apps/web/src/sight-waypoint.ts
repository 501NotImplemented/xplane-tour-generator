/**
 * A sight made a mandatory waypoint of its leg: the track must pass within
 * the usual radius (RuleLimit.waypointRadiusNm, 2 NM), checked in flight
 * like any other waypoint.
 */
import { greatCircleDistanceNm, type Sight, type TourWaypoint } from '@xtour/core';

/** A waypoint this close to the sight is that sight's. */
const SamePlaceNm = 0.05;

/** Making a sight a mandatory waypoint of its leg, where the leg can be changed. */
export interface SightWaypointAction {
  readonly isWaypoint: (sight: Sight) => boolean;
  readonly toggle: (sight: Sight) => void;
  readonly busy?: boolean;
}

export interface SightPlace {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
}

export function sightWaypoint(sight: SightPlace): TourWaypoint {
  return {
    ident: null,
    name: sight.name,
    latitude: sight.latitude,
    longitude: sight.longitude,
    radiusNm: null,
  };
}

const isAt = (waypoint: TourWaypoint, sight: SightPlace): boolean =>
  waypoint.action === undefined && greatCircleDistanceNm(waypoint, sight) <= SamePlaceNm;

export function isSightWaypoint(waypoints: readonly TourWaypoint[], sight: SightPlace): boolean {
  return waypoints.some((waypoint) => isAt(waypoint, sight));
}

/**
 * The leg's waypoints with the sight added, or taken away when it is one.
 * A new one goes where it is passed: before the first waypoint farther
 * from the departure.
 */
export function toggledWaypoints(
  waypoints: readonly TourWaypoint[],
  sight: SightPlace,
  departure: { readonly latitude: number; readonly longitude: number },
): TourWaypoint[] {
  if (isSightWaypoint(waypoints, sight)) return waypoints.filter((w) => !isAt(w, sight));
  const away = greatCircleDistanceNm(departure, sight);
  const at = waypoints.findIndex((waypoint) => greatCircleDistanceNm(departure, waypoint) > away);
  const added = sightWaypoint(sight);
  return at < 0
    ? [...waypoints, added]
    : [...waypoints.slice(0, at), added, ...waypoints.slice(at)];
}
