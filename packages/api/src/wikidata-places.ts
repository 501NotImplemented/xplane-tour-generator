/**
 * The named places at a point, from Wikidata (CC0), to call a tour's
 * unnamed waypoints by (TourApi.nameWaypoints): a bay, a cape, a lake, a
 * mountain, a castle, a village. Nothing is made up: only what lies within
 * `PlaceLimit.radiusKm` and is something a pilot sees from the air, so an
 * event, a company or a county at that point is left out.
 */
import { SightClasses, type GeoPoint, type NearbyPlace } from '@xtour/core';
import type { FetchJson } from './wikimedia-picture';

const Sparql = 'https://query.wikidata.org/sparql';
const HumanSettlement = 'Q486972';
const CoordinateDecimals = 5;
const BareItemId = /^Q\d+$/;

export const PlaceLimit = {
  /** About 1 NM: the pilot is over the place, or right beside it. */
  radiusKm: 2,
  count: 12,
} as const;

/** What may name a point besides the sights: natural features, by Wikidata class. */
const NaturalClasses = [
  'Q39594', // bay
  'Q185113', // cape
  'Q4022', // river
  'Q47521', // stream
  'Q1210950', // channel
  'Q39816', // valley
  'Q1402592', // island group
  'Q207326', // summit
  'Q184358', // reef
  'Q107679', // cliff
  'Q18389975', // flat
  'Q5926864', // group of lakes
  'Q192503', // maar
] as const;

export function placesQuery(point: GeoPoint): string {
  const center = `"Point(${point.longitude.toFixed(CoordinateDecimals)} ${point.latitude.toFixed(CoordinateDecimals)})"^^geo:wktLiteral`;
  const kinds = [...Object.keys(SightClasses), ...NaturalClasses].map((id) => `wd:${id}`);
  return [
    'SELECT DISTINCT ?place ?placeLabel ?distance WHERE {',
    '  SERVICE wikibase:around { ?place wdt:P625 ?location .',
    `    bd:serviceParam wikibase:center ${center} .`,
    `    bd:serviceParam wikibase:radius "${PlaceLimit.radiusKm}" .`,
    '    bd:serviceParam wikibase:distance ?distance . }',
    `  ?place wdt:P31 ?kind .`,
    `  FILTER(?kind IN (${kinds.join(', ')}) || EXISTS { ?kind wdt:P279* wd:${HumanSettlement} })`,
    '  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,de,fr,es,it,pl,cs,pt" . }',
    `} ORDER BY ?distance LIMIT ${PlaceLimit.count}`,
  ].join('\n');
}

interface SparqlAnswer {
  readonly results: {
    readonly bindings: readonly {
      readonly placeLabel?: { readonly value?: string };
      readonly distance?: { readonly value?: string };
    }[];
  };
}

/** The named places of an answer, nearest first. */
export function nearbyPlaces(answer: unknown): NearbyPlace[] {
  return (answer as SparqlAnswer).results.bindings.flatMap((binding) => {
    const name = binding.placeLabel?.value?.trim() ?? '';
    const distanceKm = Number(binding.distance?.value);
    return name === '' || BareItemId.test(name) || !Number.isFinite(distanceKm)
      ? []
      : [{ name, distanceKm }];
  });
}

/** The lookup; it fails when Wikidata does not answer. */
export const nearbyPlacesLookup =
  (fetchJson: FetchJson) =>
  async (point: GeoPoint): Promise<readonly NearbyPlace[]> =>
    nearbyPlaces(
      await fetchJson(
        `${Sparql}?${new URLSearchParams({ query: placesQuery(point), format: 'json' })}`,
      ),
    );
