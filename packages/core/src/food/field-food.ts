/**
 * Where to eat at a field, for the $100 hamburger: restaurants, cafés and
 * the like that OpenStreetMap has near the airport, named only, nearest
 * first. Nothing is made up: a field with none known says so, and "known
 * to OpenStreetMap" is all it means; opening hours are the pilot's to check.
 */
import { greatCircleDistanceMeters, type GeoPoint } from '../geo/great-circle';

/** The kinds asked for, OpenStreetMap's `amenity` values. */
export const EateryKind = {
  restaurant: 'restaurant',
  cafe: 'cafe',
  fastFood: 'fast_food',
  pub: 'pub',
  biergarten: 'biergarten',
  foodCourt: 'food_court',
} as const;
export type EateryKind = (typeof EateryKind)[keyof typeof EateryKind];

export const FoodLimit = {
  /** How far from the airport's reference point: a walk from the apron. */
  radiusMeters: 2000,
  /** Within this, it is as good as on the field. */
  onFieldMeters: 600,
  /** The most shown for one field. */
  shown: 5,
  /** Kept between lookups. */
  cacheDays: 30,
} as const;

export interface Eatery {
  readonly name: string;
  readonly kind: EateryKind;
  readonly latitude: number;
  readonly longitude: number;
  /** From the airport's reference point. */
  readonly distanceMeters: number;
  readonly onField: boolean;
  /** `node/123`: the OpenStreetMap object, for a link. */
  readonly osm: string;
}

/** What OpenStreetMap has to eat near a field, as the pilot sees it. */
export interface FieldFood {
  readonly ident: string;
  readonly eateries: readonly Eatery[];
  /** When OpenStreetMap was read. */
  readonly fetchedAt: string;
}

/** An element of Overpass's JSON answer (`out center`). */
export interface OverpassElement {
  readonly type: string;
  readonly id: number;
  readonly lat?: number;
  readonly lon?: number;
  readonly center?: { readonly lat: number; readonly lon: number };
  readonly tags?: Readonly<Record<string, string>>;
}

const Kinds = new Set<string>(Object.values(EateryKind));

/** The places to eat in an Overpass answer: named, near enough, nearest first, each once. */
export function fieldEateries(
  field: GeoPoint,
  elements: readonly OverpassElement[],
  language?: string,
): Eatery[] {
  const found = new Map<string, Eatery>();
  for (const element of elements) {
    const latitude = element.lat ?? element.center?.lat;
    const longitude = element.lon ?? element.center?.lon;
    const tags = element.tags ?? {};
    const kind = tags.amenity;
    const name = (language === undefined ? undefined : tags[`name:${language}`]) ?? tags.name;
    if (latitude === undefined || longitude === undefined || kind === undefined) continue;
    if (!Kinds.has(kind) || name === undefined || name.trim() === '') continue;
    const distanceMeters = Math.round(greatCircleDistanceMeters(field, { latitude, longitude }));
    if (distanceMeters > FoodLimit.radiusMeters) continue;
    const eatery: Eatery = {
      name: name.trim(),
      kind: kind as EateryKind,
      latitude,
      longitude,
      distanceMeters,
      onField: distanceMeters <= FoodLimit.onFieldMeters,
      osm: `${element.type}/${element.id}`,
    };
    // The same place drawn as a building and a point: keep the nearer.
    const key = `${eatery.kind}|${eatery.name.toLowerCase()}`;
    const kept = found.get(key);
    if (kept === undefined || kept.distanceMeters > distanceMeters) found.set(key, eatery);
  }
  return [...found.values()]
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.name.localeCompare(b.name))
    .slice(0, FoodLimit.shown);
}
