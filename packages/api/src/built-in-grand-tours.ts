/**
 * The grand tours that come with the app (BuiltInGrandTours in the core),
 * ready in the library once the airport database is ready: each stage is
 * saved as a tour, its legs briefed from the guide, and the stages joined
 * into an authored grand tour that is flown as it is.
 *
 * Each is added once. A small file in the data folder remembers which
 * were added, so a grand tour the pilot deleted does not come back. One
 * the database cannot build (an airport X-Plane does not have) is tried
 * again on the next start, and the stage tours made for it are removed.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BuiltInGrandTours,
  FlightRules,
  builtInLegBriefing,
  type BuiltInGrandTour,
  type BuiltInLeg,
  type LnmplnPlan,
  type LnmplnPoint,
} from '@xtour/core';
import type { TourApi } from './tour-api';

/** The tag of the stage tours, to find them in the library. */
export const BuiltInGrandTourTag = 'built-in';
/** The language of the guides' text. */
const GuideLanguage = 'en';
const AirportType = 'AIRPORT';
const WaypointType = 'USER';
const MarkerIndentation = 2;

interface Marker {
  readonly added: readonly string[];
}

export async function readMarker(file: string): Promise<Set<string>> {
  try {
    const marker = JSON.parse(await readFile(file, 'utf8')) as Partial<Marker>;
    return new Set(Array.isArray(marker.added) ? marker.added : []);
  } catch {
    return new Set();
  }
}

export async function writeMarker(file: string, added: ReadonlySet<string>): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  const marker: Marker = { added: [...added].sort() };
  await writeFile(temporary, `${JSON.stringify(marker, null, MarkerIndentation)}\n`, 'utf8');
  await rename(temporary, file);
}

/** An airport by its ident alone: the database places it. */
const airport = (ident: string): LnmplnPoint => ({
  name: null,
  ident,
  type: AirportType,
  latitude: Number.NaN,
  longitude: Number.NaN,
  altitudeFeet: null,
});

/** A leg as the plan of a VFR flight: its airports and the places on its way. */
export function builtInLegPlan(leg: BuiltInLeg): LnmplnPlan {
  return {
    flightRules: FlightRules.vfr,
    cruiseFeet: null,
    departure: airport(leg.from),
    destination: airport(leg.to),
    waypoints: (leg.via ?? []).map((place) => ({
      name: place.name,
      ident: place.ident,
      type: WaypointType,
      latitude: place.latitude,
      longitude: place.longitude,
      altitudeFeet: null,
    })),
    alternates: [],
  };
}

/** Saves the stage tours and the grand tour; on a failure, removes the stages saved. */
async function addOne(api: TourApi, grand: BuiltInGrandTour): Promise<string> {
  const tourIds: string[] = [];
  try {
    for (const stage of grand.stages) {
      const { tour } = await api.importPlans({
        name: stage.name,
        aircraftClass: grand.aircraftClass,
        description: stage.description,
        plans: stage.legs.map((leg, index) => ({
          file: { name: `${stage.name}, leg ${index + 1}` },
          plan: builtInLegPlan(leg),
        })),
      });
      tourIds.push(tour.id);
      await api.updateTour({
        id: tour.id,
        tags: [BuiltInGrandTourTag],
        legs: stage.legs.map((leg, index) => ({
          index,
          booklet: { [GuideLanguage]: builtInLegBriefing(leg, grand.guideKts) },
        })),
      });
    }
    const { grandTour } = await api.createAuthoredGrandTour({
      name: grand.name,
      tourIds,
      source: grand.source,
    });
    return grandTour.id;
  } catch (error) {
    for (const id of tourIds) await api.removeTour({ id }).catch(() => undefined);
    throw error;
  }
}

export interface BuiltInGrandToursResult {
  /** The built-in grand tours added now, by their own id. */
  readonly added: readonly string[];
  /** Those that could not be built this time, and why. */
  readonly failed: readonly { readonly id: string; readonly reason: string }[];
}

/**
 * Adds the built-in grand tours not added before. `markerFile` remembers
 * them between starts.
 */
export async function addBuiltInGrandTours(
  api: TourApi,
  markerFile: string,
  grandTours: readonly BuiltInGrandTour[] = BuiltInGrandTours,
): Promise<BuiltInGrandToursResult> {
  const done = await readMarker(markerFile);
  const added: string[] = [];
  const failed: { id: string; reason: string }[] = [];
  for (const grand of grandTours) {
    if (done.has(grand.id)) continue;
    try {
      await addOne(api, grand);
      done.add(grand.id);
      added.push(grand.id);
    } catch (error) {
      failed.push({ id: grand.id, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  if (added.length > 0) await writeMarker(markerFile, done);
  return { added, failed };
}
