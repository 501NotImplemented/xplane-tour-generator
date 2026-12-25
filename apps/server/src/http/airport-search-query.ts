/**
 * The query string of `GET /api/airports/search`: words and filters (see
 * AirportSearchParam). Lists are comma-separated; flags are 1 or true.
 */
import { z } from 'zod';
import { AirportSearchParam as Param, type AirportSearchFilters } from '@xtour/core';
import { AirportKind, OurAirportType, SurfaceCategory } from '@xtour/data';

const MaxSearchResults = 50;
const MaxQueryLength = 100;
const MaxListItems = 50;
/** Longer than any runway on Earth; a guard against nonsense, not a rule. */
const MaxRunwayMeters = 20_000;

const enumValues = <T extends Record<string, string>>(values: T) =>
  Object.values(values) as [T[keyof T], ...T[keyof T][]];

/** A comma-separated list: "a,b" becomes ["a", "b"], each checked by `item`. */
function commaList<T extends z.ZodType>(item: T) {
  return z
    .preprocess(
      (value) =>
        typeof value === 'string'
          ? value
              .split(',')
              .map((part) => part.trim())
              .filter((part) => part !== '')
          : value,
      z.array(item).max(MaxListItems),
    )
    .optional();
}

const flag = z
  .enum(['1', 'true', '0', 'false'])
  .transform((value) => value === '1' || value === 'true')
  .optional();

export const AirportSearchQuery = z.object({
  [Param.query]: z.string().max(MaxQueryLength).default(''),
  [Param.limit]: z.coerce.number().int().min(1).max(MaxSearchResults).optional(),
  [Param.kinds]: commaList(z.enum(enumValues(AirportKind))),
  [Param.surfaces]: commaList(z.enum(enumValues(SurfaceCategory))),
  [Param.minRunwayMeters]: z.coerce.number().min(0).max(MaxRunwayMeters).optional(),
  [Param.countries]: commaList(z.string().regex(/^[A-Z]{2}$/)),
  [Param.types]: commaList(z.enum(enumValues(OurAirportType))),
  [Param.openOnly]: flag,
  [Param.installedOnly]: flag,
  [Param.toInstallOnly]: flag,
  [Param.scheduledOnly]: flag,
});
export type AirportSearchQuery = z.output<typeof AirportSearchQuery>;

/** The filters of a parsed query, leaving out those not given. */
export function searchFilters(query: AirportSearchQuery): AirportSearchFilters {
  const filters: {
    -readonly [K in keyof AirportSearchFilters]: AirportSearchFilters[K];
  } = {};
  if (query.kind) filters.kinds = query.kind;
  if (query.surface) filters.surfaces = query.surface;
  if (query.minRunway !== undefined) filters.minRunwayMeters = query.minRunway;
  if (query.country) filters.countries = query.country;
  if (query.type) filters.types = query.type;
  if (query.open !== undefined) filters.openOnly = query.open;
  if (query.installed !== undefined) filters.installedOnly = query.installed;
  if (query.toInstall !== undefined) filters.toInstallOnly = query.toInstall;
  if (query.scheduled !== undefined) filters.scheduledOnly = query.scheduled;
  return filters;
}
