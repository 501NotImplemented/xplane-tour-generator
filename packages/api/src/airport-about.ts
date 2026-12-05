/**
 * What Wikipedia says about an airport and the place it serves, for the leg
 * details (as IVAO tour pages describe each leg's airports).
 *
 * The airport's Wikidata item comes from its Wikipedia link (OurAirports)
 * or, without one, from its ICAO code (Wikidata P239). The text is the
 * opening of the item's article in the UI language, else English, else the
 * linked language. The place is the item's "place served by transport hub"
 * (P931), told the same way. Only what Wikipedia has is shown: nothing is
 * made up, and an airport without an article has no text.
 */
import type { AirportAbout, WikipediaExtract } from '@xtour/core';
import { articleOf, type FetchJson } from './wikimedia-picture';

/** The airport, as the lookup needs it. */
export interface AboutAirport {
  readonly ident: string;
  readonly icaoCode: string | null;
  readonly wikipediaLink: string | null;
}

const Wikidata = 'https://www.wikidata.org/w/api.php';
const FallbackLanguage = 'en';
const Sentences = 3;
const MaxText = 900;
const ServedPlace = 'P931';
const IcaoProperty = 'P239';
const IcaoCode = /^[A-Z]{4}$/;
const CacheLimit = 500;

const query = (base: string, params: Record<string, string>): string =>
  `${base}?${new URLSearchParams({ ...params, format: 'json', formatversion: '2', origin: '*' })}`;

const wikipediaApi = (language: string): string => `https://${language}.wikipedia.org/w/api.php`;

/** A value deep in a JSON answer, or undefined. */
function at(value: unknown, ...path: (string | number)[]): unknown {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string | number, unknown>)[key];
  }
  return current;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** The Wikidata item of an article, e.g. "Q1236432". */
async function itemOfArticle(fetchJson: FetchJson, link: string): Promise<string | undefined> {
  const article = articleOf(link);
  if (article === undefined) return undefined;
  const answer = await fetchJson(
    query(article.api, {
      action: 'query',
      prop: 'pageprops',
      ppprop: 'wikibase_item',
      redirects: '1',
      titles: article.title,
    }),
  );
  return text(at(answer, 'query', 'pages', 0, 'pageprops', 'wikibase_item'));
}

/** The Wikidata item of an airport by its ICAO code. */
async function itemOfIcao(fetchJson: FetchJson, icao: string): Promise<string | undefined> {
  const answer = await fetchJson(
    query(Wikidata, {
      action: 'query',
      list: 'search',
      srsearch: `haswbstatement:${IcaoProperty}=${icao}`,
      srlimit: '1',
    }),
  );
  return text(at(answer, 'query', 'search', 0, 'title'));
}

interface Item {
  readonly sitelinks: Record<string, string>;
  readonly served: string | undefined;
}

/** An item's Wikipedia titles by wiki ("ukwiki" → title) and the place it serves. */
async function item(fetchJson: FetchJson, id: string): Promise<Item | undefined> {
  const answer = await fetchJson(
    query(Wikidata, { action: 'wbgetentities', ids: id, props: 'sitelinks|claims' }),
  );
  const entity = at(answer, 'entities', id);
  if (entity === undefined) return undefined;
  const sitelinks: Record<string, string> = {};
  const links = at(entity, 'sitelinks');
  if (typeof links === 'object' && links !== null)
    for (const [site, link] of Object.entries(links)) {
      const title = text(at(link, 'title'));
      if (title !== undefined) sitelinks[site] = title;
    }
  const served = text(at(entity, 'claims', ServedPlace, 0, 'mainsnak', 'datavalue', 'value', 'id'));
  return { sitelinks, served };
}

/** The languages to tell in, best first, without repeats. */
export function languagesFor(uiLanguage: string, linked: string | undefined): string[] {
  return [...new Set([uiLanguage, FallbackLanguage, ...(linked === undefined ? [] : [linked])])];
}

/** The opening sentences of an article, cut at a sentence end. */
export function shortened(extract: string): string {
  const flat = extract.replace(/\s+/g, ' ').trim();
  if (flat.length <= MaxText) return flat;
  const cut = flat.slice(0, MaxText);
  const end = cut.lastIndexOf('. ');
  return end > 0 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

async function extractOf(
  fetchJson: FetchJson,
  found: Item,
  languages: readonly string[],
): Promise<WikipediaExtract | null> {
  for (const language of languages) {
    const title = found.sitelinks[`${language.replace(/-/g, '_')}wiki`];
    if (title === undefined) continue;
    const answer = await fetchJson(
      query(wikipediaApi(language), {
        action: 'query',
        prop: 'extracts|info',
        inprop: 'url',
        exintro: '1',
        explaintext: '1',
        exsentences: String(Sentences),
        redirects: '1',
        titles: title,
      }),
    );
    const page = at(answer, 'query', 'pages', 0);
    const extract = text(at(page, 'extract'));
    if (extract === undefined) continue;
    return {
      title: text(at(page, 'title')) ?? title,
      text: shortened(extract),
      url:
        text(at(page, 'fullurl')) ??
        `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      language,
    };
  }
  return null;
}

/** What Wikipedia says about the airport and its place, in the UI language where it can. */
export async function findAirportAbout(
  airport: AboutAirport,
  uiLanguage: string,
  fetchJson: FetchJson,
): Promise<AirportAbout> {
  const linked = airport.wikipediaLink === null ? undefined : articleOf(airport.wikipediaLink)?.api;
  const linkedLanguage =
    linked === undefined ? undefined : /^https:\/\/([a-z-]+)\./.exec(linked)?.[1];
  const icao = airport.icaoCode ?? (IcaoCode.test(airport.ident) ? airport.ident : null);
  const id =
    (airport.wikipediaLink === null
      ? undefined
      : await itemOfArticle(fetchJson, airport.wikipediaLink)) ??
    (icao === null ? undefined : await itemOfIcao(fetchJson, icao));
  if (id === undefined) return { airport: null, place: null };
  const found = await item(fetchJson, id);
  if (found === undefined) return { airport: null, place: null };
  const languages = languagesFor(uiLanguage, linkedLanguage);
  const about = await extractOf(fetchJson, found, languages);
  const served = found.served === undefined ? undefined : await item(fetchJson, found.served);
  const place = served === undefined ? null : await extractOf(fetchJson, served, languages);
  return { airport: about, place };
}

/**
 * The lookup with an in-memory cache per airport and language: Wikipedia is
 * asked once a run. A failed lookup is forgotten, to be tried again.
 */
export function airportAboutLookup(
  fetchJson: FetchJson,
): (airport: AboutAirport, uiLanguage: string) => Promise<AirportAbout> {
  const cache = new Map<string, Promise<AirportAbout>>();
  return (airport, uiLanguage) => {
    const key = `${airport.ident}|${uiLanguage}`;
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    if (cache.size >= CacheLimit) cache.clear();
    const lookup = findAirportAbout(airport, uiLanguage, fetchJson);
    cache.set(key, lookup);
    lookup.catch(() => cache.delete(key));
    return lookup;
  };
}
