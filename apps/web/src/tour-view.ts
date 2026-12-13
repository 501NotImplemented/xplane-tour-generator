/**
 * Texts and small conversions of the Tours card (M5), kept apart from the
 * component so they can be tested without a browser.
 */
import type { TFunction } from 'i18next';
import {
  CommonKey,
  RouteTopology,
  TourLimit,
  TourStatus,
  TourEditKind,
  TourType,
  cheapestInsertion,
  isLoopType,
  type FindAirportsResponse,
  type GeoPoint,
  type Tour,
  type TourEdit,
} from '@xtour/core';
import type { ImportResult, ImportWarning } from './api-client';
import type { DrawnRoute } from './map/route-layers';
import type { DescribedRoute } from './route-description';

const StatusKeys: Readonly<Record<TourStatus, CommonKey>> = {
  [TourStatus.planned]: CommonKey.toursStatusPlanned,
  [TourStatus.inProgress]: CommonKey.toursStatusInProgress,
  [TourStatus.completed]: CommonKey.toursStatusCompleted,
};

export function statusText(status: TourStatus, t: TFunction): string {
  return t(StatusKeys[status]);
}

/** "grid, An-2 ,, VFR" → ["grid", "An-2", "VFR"], within the schema's limits. */
export function parseTags(text: string): string[] {
  const tags = text
    .split(',')
    .map((tag) => tag.trim().slice(0, TourLimit.maxTagLength))
    .filter((tag) => tag !== '');
  return [...new Set(tags)].slice(0, TourLimit.maxTags);
}

export function topologyOf(tour: Pick<Tour, 'type'>): RouteTopology {
  if (tour.type === TourType.radialLoop) return RouteTopology.radialLoop;
  if (tour.type === TourType.hubAndSpoke) return RouteTopology.hubAndSpoke;
  return RouteTopology.pointToPoint;
}

/** The tour as the map draws it. */
export function drawnTour(tour: Tour): DrawnRoute {
  return { airports: tour.stops, legs: tour.legs };
}

/** The stops the user can change (editableIdents), with their places. */
function editableStops(tour: Pick<Tour, 'type' | 'stops'>): Tour['stops'] {
  return isLoopType(tour.type) ? tour.stops.slice(0, -1) : tour.stops;
}

/** Map editing: the airport added where it lengthens the route least. */
export function addOnMapEdit(
  tour: Pick<Tour, 'type' | 'stops'>,
  airport: GeoPoint & { readonly ident: string },
): TourEdit {
  return {
    kind: TourEditKind.add,
    index: cheapestInsertion(editableStops(tour), isLoopType(tour.type), airport),
    ident: airport.ident,
  };
}

/**
 * Map editing: the airport taken out of the route, or undefined when it is
 * not a stop the user can remove. A loop keeps its base; an airport flown
 * to more than once loses its last visit.
 */
export function removeOnMapEdit(
  tour: Pick<Tour, 'type' | 'stops'>,
  ident: string,
): TourEdit | undefined {
  const idents = editableStops(tour).map((stop) => stop.ident);
  const index = idents.lastIndexOf(ident);
  if (index === -1 || (isLoopType(tour.type) && index === 0)) return undefined;
  return { kind: TourEditKind.remove, index };
}

/** The tour as the route descriptions read it. */
export function describedTour(tour: Tour): DescribedRoute {
  return {
    airports: tour.stops,
    legs: tour.legs,
    totalNm: tour.totals.totalNm,
    flightMinutes: tour.totals.flightMinutes,
    days: tour.totals.days,
  };
}

export function importWarningText(warning: ImportWarning, t: TFunction): string {
  const ident = warning.ident ?? '';
  const distance = Math.round(Math.abs(warning.nm ?? 0));
  switch (warning.code) {
    case 'unresolved-airport':
      return t(CommonKey.toursWarnUnresolved, { ident });
    case 'airport-moved':
      return t(CommonKey.toursWarnMoved, { ident, distance });
    case 'airport-renamed':
      return t(CommonKey.toursWarnRenamed, { ident });
    case 'distance-changed':
      return t(CommonKey.toursWarnDistance, { distance });
    case 'no-scenery':
      return t(CommonKey.toursWarnNoScenery, { ident });
    case 'skipped-file':
      return t(CommonKey.toursWarnSkipped, { file: warning.file ?? '' });
    case 'not-recalculated':
      return t(CommonKey.toursWarnNotRecalculated);
    case 'added-leg':
      return t(CommonKey.lnmWarnAddedLeg, { ident });
    default:
      return warning.code;
  }
}

export function importText(result: ImportResult, t: TFunction): string {
  const name = result.tour.name;
  switch (result.action) {
    case 'replaced':
      return t(CommonKey.toursImportReplaced, { name });
    case 'copied':
      return t(CommonKey.toursImportCopied, { name });
    default:
      return t(CommonKey.toursImported, { name });
  }
}

/** "2027-06-15T06:00:00.000Z" → "2027-06-15T06:00" (datetime-local, read as UTC). */
export function toDateTimeLocal(iso: string): string {
  return iso.slice(0, 'YYYY-MM-DDTHH:mm'.length);
}

/** "2027-06-15T06:00" (UTC) → ISO 8601, or undefined when not a time. */
export function fromDateTimeLocal(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const time = Date.parse(`${value}:00Z`);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

/** The tour's details as the edit form shows them. */
export interface TourDetails {
  readonly name: string;
  readonly description: string;
  readonly authorName: string;
  readonly tags: string;
  /** "YYYY-MM-DDTHH:mm" (UTC): the form keeps minutes, not seconds. */
  readonly plannedAt: string;
}

export function tourDetails(
  tour: Pick<Tour, 'name' | 'description' | 'author' | 'tags' | 'plannedAt'>,
): TourDetails {
  return {
    name: tour.name,
    description: tour.description,
    authorName: tour.author.name ?? '',
    tags: tour.tags.join(', '),
    plannedAt: toDateTimeLocal(tour.plannedAt),
  };
}

type DetailField = keyof TourDetails;
const DetailFields: readonly DetailField[] = [
  'name',
  'description',
  'authorName',
  'tags',
  'plannedAt',
];

/** Whether two form values say the same (spaces around a name, tag spelling). */
function sameDetail(field: DetailField, a: string, b: string): boolean {
  switch (field) {
    case 'name':
    case 'authorName':
      return a.trim() === b.trim();
    case 'tags':
      return parseTags(a).join(',') === parseTags(b).join(',');
    default:
      return a === b;
  }
}

/**
 * The fields the pilot changed since the form took the tour's values
 * (`base`), as a change to send; undefined when nothing changed. Only
 * those are sent, so what another writer changed meanwhile (the shipped
 * texts of a World VFR tour, an MCP edit) is not written back.
 */
export function changedDetails(
  typed: TourDetails,
  base: TourDetails,
):
  | {
      name?: string;
      description?: string;
      authorName?: string | null;
      tags?: string[];
      plannedAt?: string;
    }
  | undefined {
  const changed = DetailFields.filter((field) => !sameDetail(field, typed[field], base[field]));
  if (changed.length === 0) return undefined;
  const plannedAt = fromDateTimeLocal(typed.plannedAt);
  return {
    ...(changed.includes('name') ? { name: typed.name.trim() } : {}),
    ...(changed.includes('description') ? { description: typed.description } : {}),
    ...(changed.includes('authorName')
      ? { authorName: typed.authorName.trim() === '' ? null : typed.authorName.trim() }
      : {}),
    ...(changed.includes('tags') ? { tags: parseTags(typed.tags) } : {}),
    ...(changed.includes('plannedAt') && plannedAt !== undefined ? { plannedAt } : {}),
  };
}

/**
 * The form after the tour changed elsewhere: a field the pilot has not
 * touched (still its `base` value) takes the tour's new value; one the
 * pilot is changing keeps what they typed.
 */
export function syncedDetails(
  typed: TourDetails,
  base: TourDetails,
  next: TourDetails,
): TourDetails {
  const synced = { ...typed };
  for (const field of DetailFields) {
    if (sameDetail(field, typed[field], base[field])) synced[field] = next[field];
  }
  return synced;
}

/** The tour's airports, once each, as X-Plane names them (no spaces). */
export function tourIdents(tour: Pick<Tour, 'stops'>): string[] {
  return [...new Set(tour.stops.map((stop) => stop.ident.replace(/\s+/g, '').toUpperCase()))];
}

/** What the check against X-Plane's navigation data found. */
export function xplaneCheckMessage(
  result: FindAirportsResponse,
  t: TFunction,
): { text: string; error?: boolean } {
  if (result.missing.length === 0) {
    return { text: t(CommonKey.toursAllInXPlane, { count: result.found.length }) };
  }
  return {
    text: t(CommonKey.toursMissingInXPlane, { idents: result.missing.join(', ') }),
    error: true,
  };
}

const MaxFileNameLength = 80;
const ForbiddenInFileNames = /[<>:"/\\|?*]/g;
const FirstPrintable = ' ';

/** "Довкола Франкфурта, без EDDF.pdf": the tour's name, safe as a Windows file name. */
export function bookletFileName(tourName: string): string {
  const safe = [...tourName]
    .map((character) => (character < FirstPrintable ? ' ' : character))
    .join('')
    .replace(ForbiddenInFileNames, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, MaxFileNameLength)
    .trim();
  return `${safe === '' ? 'booklet' : safe}.pdf`;
}
