/**
 * Airline hubs from Wikidata (CC0): an airline's base when the route data
 * has no routes for it, as most airlines in the lists have none. Matched by
 * ICAO code; when one code belongs to several airlines over the years, the
 * name decides.
 */

export const WikidataHubSource = {
  name: 'Wikidata',
  site: 'https://www.wikidata.org',
  license: 'CC0 1.0',
  endpoint: 'https://query.wikidata.org/sparql',
  /** Airlines (ICAO code, P230) with their hubs (P113) that have an ICAO code (P239). */
  query: [
    'SELECT ?airline ?icao ?name ?hubIcao WHERE {',
    '  ?airline wdt:P230 ?icao; wdt:P113 ?hub.',
    '  ?hub wdt:P239 ?hubIcao.',
    '  OPTIONAL { ?airline rdfs:label ?name. FILTER(LANG(?name) = "en") }',
    '}',
  ].join('\n'),
} as const;

/** One airline of Wikidata with its hubs' ICAO codes. */
export interface WikidataHubs {
  readonly icao: string;
  readonly name: string;
  readonly hubs: readonly string[];
}

const AirlineCode = /^[A-Z]{3}$/u;
const AirportCode = /^[A-Z0-9]{3,4}$/u;

interface Binding {
  readonly [key: string]: { readonly value?: unknown } | undefined;
}

const value = (binding: Binding, key: string): string => {
  const raw = binding[key]?.value;
  return typeof raw === 'string' ? raw.trim() : '';
};

/** The airlines of the query's JSON answer, each once with its hubs sorted. */
export function parseWikidataHubs(json: unknown): WikidataHubs[] {
  const bindings = (json as { results?: { bindings?: unknown } } | null)?.results?.bindings;
  if (!Array.isArray(bindings)) return [];
  const byAirline = new Map<string, { icao: string; name: string; hubs: Set<string> }>();
  for (const binding of bindings as Binding[]) {
    const icao = value(binding, 'icao').toUpperCase();
    const hub = value(binding, 'hubIcao').toUpperCase();
    if (!AirlineCode.test(icao) || !AirportCode.test(hub)) continue;
    const key = value(binding, 'airline') || icao;
    const entry = byAirline.get(key) ?? { icao, name: value(binding, 'name'), hubs: new Set() };
    entry.hubs.add(hub);
    byAirline.set(key, entry);
  }
  return [...byAirline.values()]
    .map(({ icao, name, hubs }) => ({ icao, name, hubs: [...hubs].sort() }))
    .sort((a, b) => a.icao.localeCompare(b.icao) || a.name.localeCompare(b.name));
}

/** The words of a name that tell airlines apart ("Airlines", "Air" and the like left out). */
const CommonWords = new Set(['air', 'airline', 'airlines', 'airways', 'aviation', 'avia', 'the']);
function nameWords(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word !== '' && !CommonWords.has(word)),
  );
}

/**
 * The hubs of an airline: those of the Wikidata airline with its ICAO
 * code; when several have it, the one whose name shares a word with it.
 * Undefined: none, or no way to tell which.
 */
export function wikidataHubsOf(
  airline: { readonly icao: string; readonly name: string },
  byIcao: ReadonlyMap<string, readonly WikidataHubs[]>,
): readonly string[] | undefined {
  const candidates = byIcao.get(airline.icao.toUpperCase()) ?? [];
  if (candidates.length === 1) return candidates[0]?.hubs;
  const words = nameWords(airline.name);
  const named = candidates.filter((candidate) =>
    [...nameWords(candidate.name)].some((word) => words.has(word)),
  );
  return named.length === 1 ? named[0]?.hubs : undefined;
}

/** The airlines by ICAO code, for wikidataHubsOf. */
export function wikidataHubsByIcao(airlines: readonly WikidataHubs[]): Map<string, WikidataHubs[]> {
  const byIcao = new Map<string, WikidataHubs[]>();
  for (const airline of airlines) {
    byIcao.set(airline.icao, [...(byIcao.get(airline.icao) ?? []), airline]);
  }
  return byIcao;
}
