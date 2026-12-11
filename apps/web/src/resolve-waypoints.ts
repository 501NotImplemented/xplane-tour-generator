/**
 * Waypoint lines (rule-form.ts) as points: airport idents looked up in the
 * database, coordinates as they are. The leg rules and the generator's
 * "fly over" field read the same lines.
 */
import { CommonKey, type TourWaypoint } from '@xtour/core';
import { api } from './api-client';
import { waypointLines, type FormError } from './rule-form';

/** Waypoint lines as points: idents looked up (kept ones keep their place). */
export async function resolveWaypoints(
  text: string,
  kept: readonly TourWaypoint[] = [],
): Promise<{ waypoints: TourWaypoint[] } | { error: FormError }> {
  const parsed = waypointLines(text);
  if (!parsed.ok) return { error: parsed.error };
  const waypoints: TourWaypoint[] = [];
  for (const line of parsed.value) {
    if (!('ident' in line)) {
      waypoints.push({
        ident: null,
        name: null,
        latitude: line.latitude,
        longitude: line.longitude,
        radiusNm: line.radiusNm,
      });
      continue;
    }
    const known = kept.find((waypoint) => waypoint.ident?.toUpperCase() === line.ident);
    if (known !== undefined && line.action === undefined) {
      waypoints.push({
        ident: known.ident,
        name: known.name,
        latitude: known.latitude,
        longitude: known.longitude,
        radiusNm: line.radiusNm,
      });
      continue;
    }
    const airport = await api.airport(line.ident);
    if (airport === undefined) {
      return {
        error: {
          key:
            line.action !== undefined
              ? CommonKey.rulesFormActionAirport
              : CommonKey.rulesFormUnknownWaypoint,
          line: line.line,
        },
      };
    }
    waypoints.push({
      ident: airport.ident,
      name: airport.name,
      latitude: airport.latitude,
      longitude: airport.longitude,
      radiusNm: line.radiusNm,
      ...(line.action === undefined ? {} : { action: line.action }),
    });
  }
  return { waypoints };
}
