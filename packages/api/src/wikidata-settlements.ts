/**
 * The nearest settlement to a point, from Wikidata (CC0): a VFR leg's
 * waypoint is filed by a town's or a village's name instead of its
 * coordinates (the IVAO flight plan). Asked only when the pilot opens the
 * plan; answers kept in memory. Nothing is made up: no settlement within
 * `SettlementLimit.radiusKm`, or no answer, leaves the point as coordinates.
 *
 * Tried 2026-12-12: OpenStreetMap's reverse geocoding names the
 * municipality ("Lopushne Rural Hromada") for a point in the fields, not
 * a village; Wikidata's "around" search names the village 1 km away
 * (Novyi Oleksynets) in under two seconds.
 */
import type { GeoPoint } from '@xtour/core';
import type { FetchJson } from './wikimedia-picture';

const Sparql = 'https://query.wikidata.org/sparql';
/** Wikidata's "human settlement": towns, villages and cities are kinds of it. */
const HumanSettlement = 'Q486972';
const CoordinateDecimals = 5;
/** Points within about 100 m share an answer. */
const KeyDecimals = 3;
const CacheLimit = 500;
/** An item id without a label in any language asked: "Q12345". */
const BareItemId = /^Q\d+$/;

export const SettlementLimit = {
  /** How far a settlement may be from the point to name it. */
  radiusKm: 10,
} as const;

/** The query for the nearest settlement around a point, named in English if it can be. */
export function settlementQuery(
  point: GeoPoint,
  radiusKm: number = SettlementLimit.radiusKm,
): string {
  const center = `"Point(${point.longitude.toFixed(CoordinateDecimals)} ${point.latitude.toFixed(CoordinateDecimals)})"^^geo:wktLiteral`;
  return [
    'SELECT ?place ?placeLabel ?distance WHERE {',
    '  SERVICE wikibase:around { ?place wdt:P625 ?location .',
    `    bd:serviceParam wikibase:center ${center} .`,
    `    bd:serviceParam wikibase:radius "${radiusKm}" .`,
    '    bd:serviceParam wikibase:distance ?distance . }',
    `  ?place wdt:P31/wdt:P279* wd:${HumanSettlement} .`,
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,uk,de,fr,es,it,pl,cs,pt" . }',
    '} ORDER BY ?distance LIMIT 5',
  ].join('\n');
}

interface SparqlAnswer {
  readonly results?: {
    readonly bindings?: readonly { readonly placeLabel?: { readonly value?: string } }[];
  };
}

/** The first named settlement of an answer, nearest first. */
export function nearestSettlementName(answer: unknown): string | undefined {
  for (const binding of (answer as SparqlAnswer).results?.bindings ?? []) {
    const name = binding.placeLabel?.value?.trim();
    if (name !== undefined && name !== '' && !BareItemId.test(name)) return name;
  }
  return undefined;
}

/** The lookup: a point to its nearest settlement's name, or undefined. */
export function nearestSettlementLookup(
  fetchJson: FetchJson,
): (point: GeoPoint) => Promise<string | undefined> {
  const cache = new Map<string, Promise<string | undefined>>();
  return (point) => {
    const key = `${point.latitude.toFixed(KeyDecimals)},${point.longitude.toFixed(KeyDecimals)}`;
    let lookup = cache.get(key);
    if (lookup === undefined) {
      if (cache.size >= CacheLimit) cache.clear();
      lookup = fetchJson(
        `${Sparql}?${new URLSearchParams({ query: settlementQuery(point), format: 'json' })}`,
      )
        .then(nearestSettlementName)
        // A failure is asked again next time, and leaves the point as coordinates now.
        .catch(() => {
          cache.delete(key);
          return undefined;
        });
      cache.set(key, lookup);
    }
    return lookup;
  };
}
