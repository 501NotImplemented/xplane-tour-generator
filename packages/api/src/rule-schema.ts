/**
 * Tour and leg rules as Zod schemas, shared by the canonical tour schema
 * (tour-schema.ts) and the update input (api-inputs.ts), which may not
 * import each other's way round. Times take the forms the validator reads
 * (packages/core leg-rules.ts): a departure window in UTC times of day
 * ("06:00") or instants; validity in days ("2027-06-15") or instants.
 */
import { z } from 'zod';
import { DiversionCredit, FlightRules, LegOrder, TourLimit, WaypointAction } from '@xtour/core';
import { ApiLimit } from './api.constants';

const enumValues = <T extends Record<string, string>>(values: T) =>
  Object.values(values) as [T[keyof T], ...T[keyof T][]];

/** Control characters other than tab and line feed. */
// eslint-disable-next-line no-control-regex
const ControlCharacters = /[\u0000-\u0008\u000B-\u001F\u007F]/g;
const HtmlTag = /<\/?[a-zA-Z!][^>]*>/g;

/** Sanitized text: no control characters, no HTML tags, trimmed. */
export function cleanText(text: string): string {
  return text.replace(ControlCharacters, '').replace(HtmlTag, '').trim();
}

const RuleBound = {
  latitude: 90,
  longitude: 180,
  routeString: 1000,
  minAltitudeFeet: -2000,
  maxAltitudeFeet: 60_000,
  maxKts: 700,
  /** A leg in a day at most, minutes. */
  maxMinutes: 1440,
  maxFpm: 5000,
  maxMtowKg: 1_000_000,
} as const;

export const Text = (max: number) => z.string().max(max).transform(cleanText);
export const Name = (max: number) => Text(max).pipe(z.string().min(1));
export const Instant = z.iso.datetime({ offset: true });
// Kept as X-Plane writes it: a few apt.dat idents are lowercase ("hcsh"),
// and the airport is found, and started at, only by its own spelling.
export const Ident = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/, 'letters, digits, dashes')
  .max(ApiLimit.maxIdentLength);
export const Latitude = z.number().min(-RuleBound.latitude).max(RuleBound.latitude);
export const Longitude = z.number().min(-RuleBound.longitude).max(RuleBound.longitude);
export const Distance = z.number().min(0).max(ApiLimit.maxTotalNm);
export const AltitudeFeet = z
  .number()
  .min(RuleBound.minAltitudeFeet)
  .max(RuleBound.maxAltitudeFeet);

/** "06:00": a UTC time of day. */
const TimeOfDay = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'time of day such as 06:00');
/** "2027-06-15": a whole UTC day. */
const Day = z.iso.date();

export const WaypointSchema = z.object({
  ident: Ident.nullable(),
  name: Text(ApiLimit.maxTourNameLength).nullable(),
  latitude: Latitude,
  longitude: Longitude,
  radiusNm: Distance.nullable(),
  action: z
    .enum(enumValues(WaypointAction))
    .exactOptional()
    .describe(
      'At an airport (by ident) on the way: touch-and-go (touch down, take off again) or ' +
        'low-pass (low along the runway, no touchdown); the leg goes on',
    ),
  elevationFeet: AltitudeFeet.exactOptional().describe(
    "The airport's field elevation, feet; filled in from the database",
  ),
});

export const DiversionRuleSchema = z.object({
  allowed: z.boolean(),
  credit: z.enum(enumValues(DiversionCredit)),
});

export const LegRulesSchema = z.object({
  altitudeBand: z
    .object({ minFeet: AltitudeFeet.nullable(), maxFeet: AltitudeFeet.nullable() })
    .exactOptional(),
  speedLimit: z
    .object({ maxKts: z.number().positive().max(RuleBound.maxKts), belowFeet: AltitudeFeet })
    .exactOptional(),
  departureWindow: z
    .object({ from: z.union([TimeOfDay, Instant]), to: z.union([TimeOfDay, Instant]) })
    .exactOptional(),
  timeLimitMinutes: z.number().positive().max(RuleBound.maxMinutes).exactOptional(),
  maxTouchdownFpm: z.number().positive().max(RuleBound.maxFpm).exactOptional(),
  routeString: Text(RuleBound.routeString).exactOptional(),
  diversion: DiversionRuleSchema.exactOptional(),
});

export const TourRulesSchema = z.object({
  legOrder: z.enum(enumValues(LegOrder)),
  fullStop: z.literal(true),
  diversion: DiversionRuleSchema,
  teleportDetection: z.boolean(),
  flightRules: z.enum(enumValues(FlightRules)),
  validity: z
    .object({ from: z.union([Day, Instant]).nullable(), to: z.union([Day, Instant]).nullable() })
    .nullable(),
  allowedAircraft: z
    .object({
      categories: z.array(Name(TourLimit.maxTagLength)).max(ApiLimit.maxListItems),
      icaoTypes: z.array(Ident).max(ApiLimit.maxListItems),
      maxMtowKg: z.number().positive().max(RuleBound.maxMtowKg).nullable(),
    })
    .nullable(),
  customs: z
    .boolean()
    .exactOptional()
    .describe(
      'Clear customs at the border: a leg into another country (both not in Schengen) ' +
        'leaves from and lands at an airport of entry',
    ),
});
