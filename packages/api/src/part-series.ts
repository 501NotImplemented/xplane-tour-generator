/**
 * Tours of the library that are parts of one series (plan, section 3.10):
 * the community import saves a tour its author published in parts, or a
 * pack it cut where its flights lie too far apart, as tours named
 * "Title (2/6)", "Title Part 2 …" or "Title Stage 6-10". Such parts are
 * joined into one authored grand tour, each part a stage.
 *
 * The parts are flown in the order their ends join (the import numbers a
 * pack's parts by where they were cut, not as they are flown), and by
 * their numbers where they do not join.
 */

/** What the grouping needs of a tour. */
export interface SeriesTour {
  readonly id: string;
  readonly name: string;
  /** The first and last airport. */
  readonly from: string;
  readonly to: string;
  /** Where the tour was published, when it was imported. */
  readonly origin?:
    | {
        readonly title: string;
        readonly author: string;
        readonly site: string;
        readonly url: string;
      }
    | undefined;
}

export interface PartSeries {
  /** The series' title: the parts' name without the part. */
  readonly name: string;
  /** The parts in the order they are flown. */
  readonly tourIds: readonly string[];
  /** Where it was published: title, author and site. */
  readonly source: string;
  /** Its page, when every part comes from the same one. */
  readonly url?: string | undefined;
}

/** "Title (2/6)". */
const OfTotal = /^(.*?)\s*\((\d+)\s*\/\s*\d+\)\s*$/;
/** "Title Part 2 …", "Title – i-a-t-13-part2-…", "Title Stage 6-10". */
const PartWord = /^(.*?)[\s\-–—:]*\b(?:part|stage|etappe|teil|episode)\s*(\d+)/i;
/** Fewer parts than this are no series. */
const MinParts = 2;
const TrailingPunctuation = /[\s\-–—:.,|]+$/;

/** The series title and part number a tour's name gives, if any. */
export function seriesPart(name: string): { title: string; number: number } | undefined {
  const match = OfTotal.exec(name) ?? PartWord.exec(name);
  if (match === null) return undefined;
  const title = (match[1] ?? '').replace(TrailingPunctuation, '');
  const number = Number(match[2]);
  return title === '' || !Number.isFinite(number) ? undefined : { title, number };
}

/** The parts in flying order: each next one starts where the last ended, else by number. */
function flyingOrder<T extends { readonly number: number; readonly tour: SeriesTour }>(
  parts: readonly T[],
): T[] {
  const left = [...parts].sort((a, b) => a.number - b.number);
  const ordered: T[] = [];
  while (left.length > 0) {
    const last = ordered.at(-1);
    const joining =
      last === undefined ? -1 : left.findIndex((part) => part.tour.from === last.tour.to);
    const [next] = left.splice(joining === -1 ? 0 : joining, 1);
    if (next !== undefined) ordered.push(next);
  }
  return ordered;
}

/**
 * The series among the tours: two or more parts of the same title. Tours
 * whose title matches `skip` (case ignored) are left out.
 */
export function findPartSeries(
  tours: readonly SeriesTour[],
  skip: readonly string[] = [],
): PartSeries[] {
  const skipped = skip.map((text) => text.toLocaleLowerCase());
  const byTitle = new Map<
    string,
    { title: string; parts: { number: number; tour: SeriesTour }[] }
  >();
  for (const tour of tours) {
    const part = seriesPart(tour.name);
    if (part === undefined) continue;
    const lower = part.title.toLocaleLowerCase();
    if (skipped.some((text) => lower.includes(text))) continue;
    const entry = byTitle.get(lower) ?? { title: part.title, parts: [] };
    entry.parts.push({ number: part.number, tour });
    byTitle.set(lower, entry);
  }
  const series: PartSeries[] = [];
  for (const { title, parts } of byTitle.values()) {
    if (parts.length < MinParts) continue;
    const ordered = flyingOrder(parts);
    const origins = ordered.map((part) => part.tour.origin);
    const first = origins.find((origin) => origin !== undefined);
    const urls = new Set(origins.map((origin) => origin?.url));
    // Parts published on pages of their own: the series' title, not the first part's.
    const titles = new Set(origins.map((origin) => origin?.title));
    const sourceTitle = titles.size === 1 && first !== undefined ? first.title : title;
    series.push({
      name: title,
      tourIds: ordered.map((part) => part.tour.id),
      source: first === undefined ? title : `${sourceTitle} — ${first.author}, ${first.site}`,
      ...(first !== undefined && urls.size === 1 ? { url: first.url } : {}),
    });
  }
  return series.sort((a, b) => a.name.localeCompare(b.name));
}
