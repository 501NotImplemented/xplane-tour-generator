/**
 * What Wikipedia says about an airport and the place it serves, for the leg
 * details (as IVAO tour pages describe each leg's airports).
 *
 * The airport's Wikidata item comes from its Wikipedia link (OurAirports)
 * or, without one, from its ICAO code (Wikidata P239). The text is the
 * opening of the item's article in the UI language, else English; an
 * article only in another language (a German-only airfield) gives no text,
 * since nothing is translated. The place is the item's "place served by transport hub"
 * (P931), told the same way. Only what Wikipedia has is shown: nothing is
 * made up.
 *
 * An airfield with no item of its own (most small Ukrainian ones) is told by
 * the place it is named after: a Wikipedia article within 10 km whose title,
 * written in Latin letters, is a word of the airfield's name or city
 * ("Filyutka" finds the village "Філютка").
 */
import type { AirportAbout, WikipediaExtract } from '@xtour/core';
import { articleOf, type FetchJson } from './wikimedia-picture';

/** The airport, as the lookup needs it. */
export interface AboutAirport {
  readonly ident: string;
  readonly icaoCode: string | null;
  readonly wikipediaLink: string | null;
  readonly name?: string;
  readonly city?: string | null;
  readonly latitude?: number;
  readonly longitude?: number;
}

const Wikidata = 'https://www.wikidata.org/w/api.php';
const FallbackLanguage = 'en';
const Sentences = 3;
const MaxText = 900;
const ServedPlace = 'P931';
const IcaoProperty = 'P239';
const IcaoCode = /^[A-Z]{4}$/;
const CacheLimit = 500;
/** How far from the airfield the place it is named after may lie, in metres. */
const NearbyRadiusMeters = 10_000;
const NearbyArticles = 30;
/** Shorter words ("im", "de") are no place names. */
const MinNameKey = 3;

/** Cyrillic letters in Latin ones, loosely: only for comparing names. */
const Latin: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  є: 'ie',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  ї: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
  ъ: '',
  ы: 'y',
  э: 'e',
  ё: 'e',
  ю: 'iu',
  я: 'ia',
};

/**
 * A name reduced so that its spellings meet: "Filyutka", "Filiutka" and
 * "Філютка" all become "filiutka"; г/h/g, y/i/j and doubled letters are
 * not told apart.
 */
export function nameKey(name: string): string {
  return [...name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')]
    .map((letter) => Latin[letter] ?? letter)
    .join('')
    .replace(/[^a-z]/g, '')
    .replace(/[yj]/g, 'i')
    .replace(/[gh]/g, '')
    .replace(/w/g, 'v')
    .replace(/(.)\1+/g, '$1');
}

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

/** The languages to tell in, best first, without repeats: the reader's, then English. */
export function languagesFor(uiLanguage: string): string[] {
  return [...new Set([uiLanguage, FallbackLanguage])];
}

/**
 * What tells how a word sounds: a phonetic transcription (IPA, МФА, API,
 * AFI) or a link to a recording ("listen", "прослухати", ⓘ). The
 * application plays no sound, so such asides are left out.
 */
const Pronunciation =
  /(?<!\p{L})(?:IPA|МФА|MFA|API|AFI)\s*:|ⓘ|прослухати|послухати|\blisten\b|écouter|escuchar|anhören|ascolta|posłuchaj|ouvir|poslech|\/[^/]*[ˈˌː][^/]*\/|\[[^\]]*[ˈˌː][^\]]*\]/iu;

/** A bracketed aside without its pronunciation parts; empty when nothing else is left. */
function keptAside(inner: string): string {
  if (!Pronunciation.test(inner)) return inner;
  return inner
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !Pronunciation.test(part))
    .join('; ');
}

/**
 * The text without pronunciation asides, "Ки́їв (МФА: [ˈkɪjiu̯] ( прослухати))"
 * becoming "Київ", and without stress marks, which only dictionaries write.
 */
export function withoutPronunciation(text: string): string {
  let out = '';
  const open: string[] = [];
  const write = (piece: string) => {
    if (open.length === 0) out += piece;
    else open[open.length - 1] += piece;
  };
  for (const character of text.normalize('NFC')) {
    if (character === '(') {
      open.push('');
    } else if (character === ')' && open.length > 0) {
      const kept = keptAside(open.pop() ?? '');
      write(kept === '' ? '' : `(${kept})`);
    } else {
      write(character);
    }
  }
  for (const unclosed of open) out += `(${unclosed}`;
  return out
    .replace(/\u0301/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The opening sentences of an article, cut at a sentence end. */
export function shortened(extract: string): string {
  const flat = withoutPronunciation(extract.replace(/\s+/g, ' '));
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
    const extract = await extractOfTitle(fetchJson, language, title);
    if (extract !== null) return extract;
  }
  return null;
}

/** The place an airfield is named after, from the articles around it. */
async function nearbyPlace(
  fetchJson: FetchJson,
  airport: AboutAirport,
  languages: readonly string[],
): Promise<WikipediaExtract | null> {
  if (airport.latitude === undefined || airport.longitude === undefined) return null;
  const keys = new Set(
    [airport.name ?? '', airport.city ?? '']
      .flatMap((name) => name.split(/[^\p{L}'’-]+/u))
      .map(nameKey)
      .filter((key) => key.length >= MinNameKey),
  );
  if (keys.size === 0) return null;
  for (const language of languages) {
    const answer = await fetchJson(
      query(wikipediaApi(language), {
        action: 'query',
        list: 'geosearch',
        gscoord: `${airport.latitude}|${airport.longitude}`,
        gsradius: String(NearbyRadiusMeters),
        gslimit: String(NearbyArticles),
      }),
    );
    const found = at(answer, 'query', 'geosearch');
    if (!Array.isArray(found)) continue;
    for (const article of found) {
      const title = text(at(article, 'title'));
      if (title === undefined) continue;
      // "Григорівка (Обухівський район)": the place's name without what tells it apart.
      if (!keys.has(nameKey(title.replace(/\s*\(.*$/, '')))) continue;
      const extract = await extractOfTitle(fetchJson, language, title);
      if (extract !== null) return extract;
    }
  }
  return null;
}

async function extractOfTitle(
  fetchJson: FetchJson,
  language: string,
  title: string,
): Promise<WikipediaExtract | null> {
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
  if (extract === undefined || extract.trim() === '') return null;
  return {
    title: text(at(page, 'title')) ?? title,
    text: shortened(extract),
    url:
      text(at(page, 'fullurl')) ??
      `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    language,
  };
}

/** What Wikipedia says about the airport and its place, in the UI language where it can. */
export async function findAirportAbout(
  airport: AboutAirport,
  uiLanguage: string,
  fetchJson: FetchJson,
): Promise<AirportAbout> {
  const icao = airport.icaoCode ?? (IcaoCode.test(airport.ident) ? airport.ident : null);
  const id =
    (airport.wikipediaLink === null
      ? undefined
      : await itemOfArticle(fetchJson, airport.wikipediaLink)) ??
    (icao === null ? undefined : await itemOfIcao(fetchJson, icao));
  const languages = languagesFor(uiLanguage);
  const found = id === undefined ? undefined : await item(fetchJson, id);
  if (found === undefined)
    return { airport: null, place: await nearbyPlace(fetchJson, airport, languages) };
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
