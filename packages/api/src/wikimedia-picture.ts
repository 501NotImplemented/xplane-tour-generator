/**
 * A picture for a tour from Wikimedia Commons: a free-licence photo of one of
 * its airports.
 *
 * 1. The photos of each airport's Wikipedia article (the OurAirports link),
 *    the departure first. Lead images are often diagrams or logos, so every
 *    image of the article is looked at, not only the lead one.
 * 2. When no article gives one: geotagged Commons photos near the departure
 *    whose title names the airport or an airfield.
 *
 * Only JPEG photos at least 800 px wide under CC0, CC BY, CC BY-SA or in the
 * public domain are taken; diagrams, maps, logos and accident photos are
 * left out by their titles. A landscape photo is preferred.
 */
import type { TourPicture } from '@xtour/core';

/** An airport of the tour, as the search needs it. */
export interface PicturePlace {
  readonly ident: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly wikipediaLink: string | null;
}

export type FetchJson = (url: string) => Promise<unknown>;

export interface WikimediaOptions {
  readonly fetchJson: FetchJson;
  readonly now: () => Date;
}

const Commons = 'https://commons.wikimedia.org/w/api.php';
const ThumbWidth = 960;
const MinWidth = 800;
const LandscapeRatio = 1.2;
const GeoRadiusMeters = 5000;
const GeoLimit = 50;
const ImageLimit = 50;
/** Articles looked at: the departure and a few more stops. */
const MaxArticles = 4;
const MaxCredit = 300;
const MinWordLength = 4;

const NotAPhoto =
  /diagram|logo|map\b|locator|chart|icon|flag|seal|coat.of.arms|plan\b|layout|crash|accident|wreck|damage|silhouette|signature/i;
const FreeLicense = /^(cc0|cc[ -]by(-sa)?[ -]\d|public domain|pd\b|pdm)/i;
const AirfieldWords =
  /airport|airfield|aerodrome|airstrip|air ?strip|runway|flugplatz|flughafen|lotnisko|аеропорт|аэропорт|аеродром|аэродром|aéroport|aeropuerto|aeroporto|vliegveld/i;

interface ImageInfo {
  readonly mime?: string;
  readonly width?: number;
  readonly height?: number;
  readonly thumburl?: string;
  readonly descriptionurl?: string;
  readonly extmetadata?: Record<string, { readonly value?: unknown } | undefined>;
}

interface Candidate {
  readonly title: string;
  readonly info: ImageInfo;
}

const query = (base: string, params: Record<string, string>): string =>
  `${base}?${new URLSearchParams({ ...params, format: 'json', formatversion: '2', origin: '*' })}`;

/** "https://de.wikipedia.org/wiki/Flugplatz_Borkenberge" → its API and title. */
export function articleOf(link: string): { api: string; title: string } | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  const match = /^([a-z-]+)(\.m)?\.wikipedia\.org$/.exec(url.hostname);
  const title = url.pathname.startsWith('/wiki/') ? url.pathname.slice('/wiki/'.length) : '';
  if (match === null || title === '') return undefined;
  return {
    api: `https://${match[1]}.wikipedia.org/w/api.php`,
    title: decodeURIComponent(title).replace(/_/g, ' '),
  };
}

/** Plain text from Commons' HTML credit lines. */
export function plainText(html: unknown): string | null {
  if (typeof html !== 'string') return null;
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s,;:]+$/, '');
  return text === '' ? null : text.slice(0, MaxCredit);
}

function meta(info: ImageInfo, key: string): unknown {
  return info.extmetadata?.[key]?.value;
}

/** A usable photo, or undefined. */
export function acceptable(candidate: Candidate): boolean {
  const { info } = candidate;
  const license = plainText(meta(info, 'LicenseShortName')) ?? '';
  return (
    info.mime === 'image/jpeg' &&
    (info.width ?? 0) >= MinWidth &&
    info.thumburl !== undefined &&
    !NotAPhoto.test(candidate.title) &&
    FreeLicense.test(license)
  );
}

const landscape = (info: ImageInfo): boolean =>
  (info.width ?? 0) >= (info.height ?? Number.POSITIVE_INFINITY) * LandscapeRatio;

/** The first acceptable photo, landscape ones first; order otherwise kept. */
export function chooseFrom(candidates: readonly Candidate[]): Candidate | undefined {
  const usable = candidates.filter(acceptable);
  return usable.find((candidate) => landscape(candidate.info)) ?? usable[0];
}

function toPicture(candidate: Candidate, near: string, now: Date): TourPicture {
  const { info } = candidate;
  const thumb = new URL(info.thumburl ?? '');
  thumb.search = '';
  return {
    imageUrl: thumb.toString(),
    pageUrl:
      info.descriptionurl ??
      `https://commons.wikimedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, '_'))}`,
    title: candidate.title.replace(/^File:/, ''),
    author: plainText(meta(info, 'Artist')),
    license: plainText(meta(info, 'LicenseShortName')) ?? '',
    licenseUrl:
      typeof meta(info, 'LicenseUrl') === 'string' ? (meta(info, 'LicenseUrl') as string) : null,
    near,
    retrievedAt: now.toISOString(),
  };
}

/** Commons' details of the files, in the order given. */
async function imageInfo(fetchJson: FetchJson, titles: readonly string[]): Promise<Candidate[]> {
  if (titles.length === 0) return [];
  const answer = (await fetchJson(
    query(Commons, {
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist',
      iiurlwidth: String(ThumbWidth),
      titles: titles.slice(0, ImageLimit).join('|'),
    }),
  )) as { query?: { pages?: { title: string; imageinfo?: ImageInfo[] }[] } };
  const pages = new Map(
    (answer.query?.pages ?? []).map((page) => [page.title, page.imageinfo?.[0]] as const),
  );
  return titles.flatMap((title) => {
    const info = pages.get(title);
    return info === undefined ? [] : [{ title, info }];
  });
}

async function articleImages(fetchJson: FetchJson, link: string): Promise<string[]> {
  const article = articleOf(link);
  if (article === undefined) return [];
  const answer = (await fetchJson(
    query(article.api, {
      action: 'query',
      prop: 'images',
      imlimit: String(ImageLimit),
      redirects: '1',
      titles: article.title,
    }),
  )) as { query?: { pages?: { images?: { title: string }[] }[] } };
  // Files keep their names on Commons; the Wikipedia namespace name varies.
  return (answer.query?.pages?.[0]?.images ?? []).map(
    (image) => `File:${image.title.slice(image.title.indexOf(':') + 1)}`,
  );
}

/** Words of the airport's name that a photo title may repeat. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= MinWordLength && !AirfieldWords.test(word));
}

async function nearbyPhotos(fetchJson: FetchJson, place: PicturePlace): Promise<string[]> {
  const answer = (await fetchJson(
    query(Commons, {
      action: 'query',
      list: 'geosearch',
      gscoord: `${place.latitude}|${place.longitude}`,
      gsradius: String(GeoRadiusMeters),
      gsnamespace: '6',
      gslimit: String(GeoLimit),
    }),
  )) as { query?: { geosearch?: { title: string }[] } };
  const words = nameWords(place.name);
  return (answer.query?.geosearch ?? [])
    .map((result) => result.title)
    .filter((title) => {
      const lower = title.toLowerCase();
      return AirfieldWords.test(lower) || words.some((word) => lower.includes(word));
    });
}

/** A photo for the tour, or null when Commons has none that fits. */
export async function findWikimediaPicture(
  places: readonly PicturePlace[],
  options: WikimediaOptions,
  avoid: readonly string[] = [],
): Promise<TourPicture | null> {
  // Titles as Commons writes them, without "File:".
  const avoided = new Set(avoid.map((title) => title.replace(/^File:/, '')));
  const choose = (candidates: readonly Candidate[]): Candidate | undefined =>
    chooseFrom(
      candidates.filter((candidate) => !avoided.has(candidate.title.replace(/^File:/, ''))),
    );
  const unique = places.filter(
    (place, index) => places.findIndex((other) => other.ident === place.ident) === index,
  );
  for (const place of unique.filter((item) => item.wikipediaLink !== null).slice(0, MaxArticles)) {
    const titles = await articleImages(options.fetchJson, place.wikipediaLink ?? '');
    const chosen = choose(await imageInfo(options.fetchJson, titles));
    if (chosen !== undefined) return toPicture(chosen, place.ident, options.now());
  }
  const departure = unique[0];
  if (departure === undefined) return null;
  const chosen = choose(
    await imageInfo(options.fetchJson, await nearbyPhotos(options.fetchJson, departure)),
  );
  return chosen === undefined ? null : toPicture(chosen, departure.ident, options.now());
}

/** Wikimedia asks automated clients to name themselves. */
export const WikimediaUserAgent = 'XTourGenerator/0.1 (X-Plane tour planner)';
const RequestTimeoutMs = 15_000;

/** `fetchJson` over the network. */
export function httpFetchJson(
  userAgent: string = WikimediaUserAgent,
  timeoutMs: number = RequestTimeoutMs,
): FetchJson {
  return async (url) => {
    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`${response.status} from ${new URL(url).hostname}`);
    return response.json();
  };
}

/**
 * Wikimedia asks API clients to send one request at a time
 * (mediawiki.org, "Wikimedia APIs/Rate limits"); a booklet looks up every
 * airport at once, so its requests wait in this queue.
 */
export function oneAtATime(fetchJson: FetchJson): FetchJson {
  let queue: Promise<unknown> = Promise.resolve();
  return (url) => {
    const result = queue.then(() => fetchJson(url));
    queue = result.catch(() => undefined);
    return result;
  };
}
