/**
 * The World VFR tours that come with the app (data/world-tours): at least one
 * VFR tour for every country, each a story told leg by leg, with sights on
 * the way. Ready in the library once the airport database is ready.
 *
 * Each is added once. A small file in the data folder remembers which were
 * added, so a tour the pilot deleted does not come back. One the database
 * cannot build (an airport X-Plane does not have) is tried again on the next
 * start.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AircraftClassId, FlightRules, TourLimit, WaypointAction } from '@xtour/core';
import type { LnmplnPlan, LnmplnPoint } from '@xtour/core';
import type { TourApi } from './tour-api';
import {
  readWorldMarker,
  shippedUnchanged,
  textFingerprint,
  writeWorldMarker,
  type PreviousTexts,
  type WorldMarker,
} from './world-tour-texts';

/** The tags every World VFR tour carries, to find and filter them in the library. */
export const WorldTourTag = {
  builtIn: 'built-in',
  series: 'world-vfr',
  vfr: 'vfr',
  oceanic: 'oceanic',
} as const;
/** Who the tours credit as their author. */
export const WorldTourAuthor = 'X-Plane Tour Generator';
/** The language every text has; the others fall back to it. */
const FallbackLanguage = 'en';
/** How close the track must pass a sight on the way. */
const SightRadiusNm = 1.5;
const AirportType = 'AIRPORT';

/** A language code: en, uk, pt-BR. */
const LanguageCode = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/);
const Localized = z.record(LanguageCode, z.string().min(1));
const MaxLatitude = 90;
const MaxLongitude = 180;
const Latitude = z.number().min(-MaxLatitude).max(MaxLatitude);
const Longitude = z.number().min(-MaxLongitude).max(MaxLongitude);
const WithFallback = Localized.refine((texts) => FallbackLanguage in texts, {
  message: `needs ${FallbackLanguage}`,
});
const Ident = z.string().regex(/^[A-Z0-9-]{2,12}$/);

const ViaSchema = z.union([
  z.object({
    name: WithFallback,
    lat: Latitude,
    lon: Longitude,
    q: z
      .string()
      .regex(/^Q\d+$/)
      .optional(),
  }),
  z.object({
    airport: Ident,
    action: z.enum([WaypointAction.touchAndGo, WaypointAction.lowPass]),
    lat: Latitude,
    lon: Longitude,
  }),
]);

export const WorldTourSchema = z.object({
  id: z.string().regex(/^world-vfr-[a-z0-9-]+$/),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1),
  coversWithoutStop: z.array(z.string().regex(/^[A-Z]{2}$/)).optional(),
  aircraftClass: z.enum([
    AircraftClassId.lightPiston,
    AircraftClassId.stol,
    AircraftClassId.turboprop,
  ]),
  /** Island hops with legs over open sea longer than a VFR leg usually is. */
  oceanic: z.boolean().optional(),
  title: WithFallback,
  summary: WithFallback,
  story: WithFallback,
  legs: z
    .array(
      z.object({
        from: Ident,
        to: Ident,
        via: z.array(ViaSchema).max(TourLimit.maxWaypoints),
        briefing: WithFallback,
      }),
    )
    .min(1),
  sources: z.array(z.string()).optional(),
});
export type WorldTour = z.output<typeof WorldTourSchema>;

export interface WorldToursRead {
  readonly tours: readonly WorldTour[];
  /** Files that are not a World VFR tour, and why. */
  readonly broken: readonly { readonly file: string; readonly reason: string }[];
}

/** Reads every tour file of the folder, in the order of their names; none when there is no folder. */
export async function readWorldTours(folder: string): Promise<WorldToursRead> {
  let names: string[];
  try {
    names = (await readdir(folder)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    return { tours: [], broken: [] };
  }
  const tours: WorldTour[] = [];
  const broken: { file: string; reason: string }[] = [];
  for (const name of names) {
    try {
      const parsed = WorldTourSchema.safeParse(
        JSON.parse(await readFile(path.join(folder, name), 'utf8')),
      );
      if (parsed.success) tours.push(parsed.data);
      else broken.push({ file: name, reason: parsed.error.message });
    } catch (error) {
      broken.push({ file: name, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { tours, broken };
}

/** A text in the language asked for, else in English. */
export const inLanguage = (texts: Readonly<Record<string, string>>, language: string): string =>
  texts[language] ?? texts[FallbackLanguage] ?? '';

/** An airport by its ident alone: the database places it. */
const airport = (ident: string): LnmplnPoint => ({
  name: null,
  ident,
  type: AirportType,
  latitude: Number.NaN,
  longitude: Number.NaN,
  altitudeFeet: null,
});

/** A leg as the plan of a VFR flight between its airports. */
function legPlan(leg: WorldTour['legs'][number]): LnmplnPlan {
  return {
    flightRules: FlightRules.vfr,
    cruiseFeet: null,
    departure: airport(leg.from),
    destination: airport(leg.to),
    waypoints: [],
    alternates: [],
  };
}

/** The points of a leg as the tour keeps them: sights to pass, airports to touch. */
export function worldLegWaypoints(leg: WorldTour['legs'][number], language: string) {
  return leg.via.map((point) =>
    'airport' in point
      ? {
          ident: point.airport,
          name: null,
          latitude: point.lat,
          longitude: point.lon,
          radiusNm: null,
          action: point.action,
        }
      : {
          ident: null,
          name: inLanguage(point.name, language).slice(0, TourLimit.maxNameLength),
          latitude: point.lat,
          longitude: point.lon,
          radiusNm: SightRadiusNm,
        },
  );
}

/** The tags of a tour: the series and its countries. */
export const worldTourTags = (tour: WorldTour): string[] =>
  [
    WorldTourTag.builtIn,
    WorldTourTag.series,
    WorldTourTag.vfr,
    ...(tour.oceanic === true ? [WorldTourTag.oceanic] : []),
    ...tour.countries.map((code) => `country-${code.toLowerCase()}`),
  ].slice(0, TourLimit.maxTags);

/** A fingerprint of a shipped tour's texts: changes when a new version rewrites them. */
export const shippedFingerprint = (tour: WorldTour): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        tour.title,
        tour.summary,
        tour.story,
        tour.legs.map((leg) => [leg.briefing, leg.via]),
      ]),
    )
    .digest('hex');

/** Writes a tour's words into a saved tour: name, description, story, legs' briefings and points. */
async function writeTexts(
  api: TourApi,
  id: string,
  tour: WorldTour,
  language: string,
): Promise<string> {
  const { tour: written } = await api.updateTour({
    id,
    name: inLanguage(tour.title, language).slice(0, TourLimit.maxNameLength),
    description: inLanguage(tour.summary, language).slice(0, TourLimit.maxDescriptionLength),
    tags: worldTourTags(tour),
    authorName: WorldTourAuthor,
    briefings: Object.fromEntries(
      Object.keys(tour.story).map((code) => [
        code,
        { title: inLanguage(tour.title, code), text: inLanguage(tour.story, code) },
      ]),
    ),
    legs: tour.legs.map((leg, index) => ({
      index,
      waypoints: worldLegWaypoints(leg, language),
      booklet: leg.briefing,
    })),
  });
  return textFingerprint(written);
}

/** What the marker keeps of a tour just written. */
const recordOf = (tourId: string, texts: string, tour: WorldTour) => ({
  tourId,
  texts,
  shipped: shippedFingerprint(tour),
});

/** Saves one tour with its texts; on a failure, removes what was saved. */
async function addOne(
  api: TourApi,
  tour: WorldTour,
  language: string,
): Promise<{ id: string; texts: string }> {
  const name = inLanguage(tour.title, language).slice(0, TourLimit.maxNameLength);
  const { tour: saved } = await api.importPlans({
    name,
    aircraftClass: tour.aircraftClass,
    description: inLanguage(tour.summary, language).slice(0, TourLimit.maxDescriptionLength),
    plans: tour.legs.map((leg, index) => ({
      file: { name: `${name}, leg ${index + 1}` },
      plan: legPlan(leg),
    })),
  });
  try {
    const texts = await writeTexts(api, saved.id, tour, language);
    return { id: saved.id, texts };
  } catch (error) {
    await api.removeTour({ id: saved.id }).catch(() => undefined);
    throw error;
  }
}

export interface BuiltInWorldToursResult {
  /** The World VFR tours added now, by their own id. */
  readonly added: readonly string[];
  /** Those that could not be built this time, and why. */
  readonly failed: readonly { readonly id: string; readonly reason: string }[];
}

/**
 * Adds the World VFR tours not added before. `markerFile` remembers them
 * between starts; `language` is the interface language the names and
 * descriptions are written in.
 */
/** After every this many tours the marker is written and a batch reported. */
export const WorldToursBatch = 20;

/** Called after each batch of tours handled, and once more at the end. */
export type WorldToursProgressReport = (progress: {
  readonly done: number;
  readonly total: number;
  /** The tours added since the last report. */
  readonly added: readonly string[];
  readonly finished: boolean;
}) => void;

export async function addBuiltInWorldTours(
  api: TourApi,
  tours: readonly WorldTour[],
  markerFile: string,
  language: string,
  report?: WorldToursProgressReport,
): Promise<BuiltInWorldToursResult> {
  const marker = await readWorldMarker(markerFile);
  const done = marker.added;
  const pending = tours.filter((tour) => !done.has(tour.id));
  const added: string[] = [];
  const failed: { id: string; reason: string }[] = [];
  let batch: string[] = [];
  // The marker is written batch by batch, so tours added before the app is
  // closed half way are not added twice at the next start.
  const flush = async (handled: number, finished: boolean): Promise<void> => {
    if (batch.length > 0) await writeWorldMarker(markerFile, marker);
    report?.({ done: handled, total: pending.length, added: batch, finished });
    batch = [];
  };
  if (pending.length === 0) return { added, failed };
  report?.({ done: 0, total: pending.length, added: [], finished: false });
  for (const [index, tour] of pending.entries()) {
    try {
      const saved = await addOne(api, tour, language);
      done.add(tour.id);
      marker.tours.set(tour.id, recordOf(saved.id, saved.texts, tour));
      added.push(tour.id);
      batch.push(tour.id);
    } catch (error) {
      failed.push({ id: tour.id, reason: error instanceof Error ? error.message : String(error) });
    }
    const handled = index + 1;
    if (handled === pending.length) await flush(handled, true);
    else if (handled % WorldToursBatch === 0) await flush(handled, false);
  }
  return { added, failed };
}

export interface WorldTextsRefreshed {
  /** The tours given the texts of this version. */
  readonly updated: readonly string[];
  /** Those the pilot has edited: their words are kept. */
  readonly edited: readonly string[];
}

/** The airports of a tour, in order, as one key. */
const routeKey = (idents: readonly (string | undefined)[]): string => idents.join(' ');

/** The library's World VFR tours by their airports: how tours added by 0.9.6–0.9.7 are found. */
async function addedByRoute(api: TourApi): Promise<Map<string, string>> {
  const byRoute = new Map<string, string>();
  const { tours } = await api.listTours({ tag: WorldTourTag.series });
  for (const summary of tours) {
    const { tour: saved } = await api.getTour({ id: summary.id });
    byRoute.set(routeKey(saved.stops.map((stop) => stop.ident)), saved.id);
  }
  return byRoute;
}

/**
 * Gives the World VFR tours in the library the texts of this version, where
 * they changed and the pilot has not edited the tour's words.
 */
export async function refreshWorldTourTexts(
  api: TourApi,
  tours: readonly WorldTour[],
  markerFile: string,
  language: string,
  previous: ReadonlyMap<string, PreviousTexts>,
): Promise<WorldTextsRefreshed> {
  const marker: WorldMarker = await readWorldMarker(markerFile);
  const updated: string[] = [];
  const edited: string[] = [];
  let changed = false;
  let byRoute: Map<string, string> | undefined;
  for (const tour of tours) {
    if (!marker.added.has(tour.id)) continue;
    const record = marker.tours.get(tour.id);
    if (record?.shipped === shippedFingerprint(tour)) continue;
    byRoute ??= record === undefined ? await addedByRoute(api) : undefined;
    const tourId =
      record?.tourId ??
      byRoute?.get(routeKey([tour.legs[0]?.from, ...tour.legs.map((leg) => leg.to)]));
    if (tourId === undefined) continue;
    let saved;
    try {
      saved = (await api.getTour({ id: tourId })).tour;
    } catch {
      continue; // Deleted by the pilot.
    }
    const untouched =
      record === undefined
        ? shippedUnchanged(saved, previous.get(tour.id))
        : record.texts === textFingerprint(saved);
    if (!untouched) {
      edited.push(tour.id);
      marker.tours.set(tour.id, { ...recordOf(tourId, textFingerprint(saved), tour), texts: '' });
      changed = true;
      continue;
    }
    const texts = await writeTexts(api, tourId, tour, language);
    marker.tours.set(tour.id, recordOf(tourId, texts, tour));
    updated.push(tour.id);
    changed = true;
  }
  if (changed) await writeWorldMarker(markerFile, marker);
  return { updated, edited };
}
