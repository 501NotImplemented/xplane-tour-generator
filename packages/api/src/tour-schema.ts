/**
 * The canonical tour as a Zod schema (plan, section 13): every tour read
 * from the library or from a `.xtour` package passes through it. It checks
 * the schema version and every field, drops fields it does not know, and
 * sanitizes text: control characters and HTML tags are removed (packages
 * carry data only, no markup that could run).
 *
 * The type the schema gives is checked against `Tour` of `@xtour/core` at
 * compile time, so the two cannot drift apart.
 */
import { z } from 'zod';
import {
  AircraftClassId,
  DiversionCredit,
  Evidence,
  FlightRules,
  LegOutcome,
  LegOrder,
  StopOrigin,
  StopRole,
  TourFormat,
  TourLimit,
  TourSource,
  TourStatus,
  TourType,
  WarningCode,
  type Tour,
} from '@xtour/core';
import { ApiLimit } from './api.constants';
import { CompleteGeneratorRequest, toGeneratorRequest } from './api-inputs';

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

/** Bounds of the values: guards against nonsense, not rules. */
const Bound = {
  latitude: 90,
  longitude: 180,
  fullCircle: 360,
  halfCircle: 180,
  countryCode: 2,
  languageCode: 16,
  stationName: 200,
  classification: 40,
  routeString: 1000,
  source: 500,
  url: 2000,
  profileNm: 5000,
  cruiseKts: 700,
  minAltitudeFeet: -2000,
  maxAltitudeFeet: 60_000,
  percent: 100,
  warningsPerStop: 10,
} as const;

const Text = (max: number) => z.string().max(max).transform(cleanText);
const Name = (max: number) => Text(max).pipe(z.string().min(1));
const Instant = z.iso.datetime({ offset: true });
// Kept as X-Plane writes it: a few apt.dat idents are lowercase ("hcsh"),
// and the airport is found, and started at, only by its own spelling.
const Ident = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/, 'letters, digits, dashes')
  .max(ApiLimit.maxIdentLength);
const Latitude = z.number().min(-Bound.latitude).max(Bound.latitude);
const Longitude = z.number().min(-Bound.longitude).max(Bound.longitude);
const Degrees = z.number().min(0).max(Bound.fullCircle);
const Variation = z.number().min(-Bound.halfCircle).max(Bound.halfCircle);
const Distance = z.number().min(0).max(ApiLimit.maxTotalNm);
const Count = z.number().int().min(0);
const Percent = z.number().min(0).max(Bound.percent);
const Version = z.string().regex(/^\d+\.\d+\.\d+$/, 'semantic version such as 1.0.0');
const Country = z.string().length(Bound.countryCode).nullable();

const AircraftProfile = z.object({
  id: z.enum(enumValues(AircraftClassId)),
  minRunwayMeters: z.number().min(0).max(ApiLimit.maxRunwayMeters),
  surfaces: z.array(z.string().max(ApiLimit.maxIdentLength)).max(ApiLimit.maxListItems),
  legNm: z.object({ min: Distance, max: Distance }),
  diversionNm: z.number().positive().max(Bound.profileNm),
  avoidHubs: z.boolean(),
  cruiseKts: z.number().positive().max(Bound.cruiseKts),
  visualRules: z.boolean(),
});

const Alternate = z.object({
  ident: Ident,
  name: Text(Bound.stationName),
  latitude: Latitude,
  longitude: Longitude,
  distanceNm: Distance,
  bearingTrue: Degrees,
  bearingMagnetic: Degrees,
  longestRunwayMeters: z.number().min(0).max(ApiLimit.maxRunwayMeters),
});

const Waypoint = z.object({
  ident: Ident.nullable(),
  name: Text(ApiLimit.maxTourNameLength).nullable(),
  latitude: Latitude,
  longitude: Longitude,
  radiusNm: Distance.nullable(),
});

const DiversionRule = z.object({
  allowed: z.boolean(),
  credit: z.enum(enumValues(DiversionCredit)),
});

const AltitudeFeet = z.number().min(Bound.minAltitudeFeet).max(Bound.maxAltitudeFeet);

const LegRules = z.object({
  altitudeBand: z
    .object({ minFeet: AltitudeFeet.nullable(), maxFeet: AltitudeFeet.nullable() })
    .exactOptional(),
  speedLimit: z
    .object({ maxKts: z.number().positive().max(Bound.cruiseKts), belowFeet: AltitudeFeet })
    .exactOptional(),
  departureWindow: z.object({ from: Instant, to: Instant }).exactOptional(),
  timeLimitMinutes: z.number().positive().exactOptional(),
  maxTouchdownFpm: z.number().positive().exactOptional(),
  routeString: Text(Bound.routeString).exactOptional(),
  diversion: DiversionRule.exactOptional(),
});

const Leg = z.object({
  from: Ident,
  to: Ident,
  distanceNm: Distance,
  courseTrue: Degrees,
  courseMagnetic: Degrees,
  variation: Variation,
  departAt: Instant,
  arriveAt: Instant,
  minutes: Count,
  alternates: z.array(Alternate).max(ApiLimit.maxAlternates),
  waypoints: z.array(Waypoint).max(TourLimit.maxStops),
  rules: LegRules.nullable(),
  booklet: z
    .record(z.string().max(Bound.languageCode), Text(TourLimit.maxBookletLength))
    .nullable(),
});

const Stop = z.object({
  ident: Ident,
  name: Text(Bound.stationName),
  latitude: Latitude,
  longitude: Longitude,
  elevationFeet: AltitudeFeet.nullable(),
  isoCountry: Country,
  role: z.enum(enumValues(StopRole)),
  origin: z.enum(enumValues(StopOrigin)),
  classification: Text(Bound.classification).nullable(),
});

const Warning = z.object({
  code: z.enum(enumValues(WarningCode)),
  leg: Count.exactOptional(),
  ident: Ident.exactOptional(),
  radiusNm: Distance.exactOptional(),
  limitNm: Distance.exactOptional(),
});

/** A leg's result (M7); tours saved before M7 have none. */
const LegResult = z.object({
  index: Count,
  from: Ident,
  to: Ident,
  outcome: z.enum(enumValues(LegOutcome)),
  evidence: z.enum(enumValues(Evidence)),
  diversionTo: Ident.nullable(),
  flightId: z.uuid().nullable(),
  at: Instant,
});

const Score = z.object({
  legFit: Percent,
  variety: Percent,
  scenery: Percent,
  gaSuitability: Percent,
  alternates: Percent,
  spread: Percent,
  daylight: Percent,
  total: Percent,
});

const Picture = z.object({
  imageUrl: z.url().max(Bound.url),
  pageUrl: z.url().max(Bound.url),
  title: Name(Bound.source),
  author: Text(Bound.source).nullable(),
  license: Name(Bound.source),
  licenseUrl: z.url().max(Bound.url).nullable(),
  near: Ident,
  retrievedAt: Instant,
});

export const TourSchema = z
  .object({
    schemaVersion: z.literal(TourFormat.schemaVersion),
    id: z.uuid(),
    version: Version,
    name: Name(TourLimit.maxNameLength),
    description: Text(TourLimit.maxDescriptionLength),
    type: z.enum(enumValues(TourType)),
    tags: z.array(Name(TourLimit.maxTagLength)).max(TourLimit.maxTags),
    favorite: z.boolean(),
    author: z.object({
      name: Text(TourLimit.maxAuthorLength).nullable(),
      source: z.enum(enumValues(TourSource)),
    }),
    createdAt: Instant,
    updatedAt: Instant,
    aircraft: z.object({ classId: z.enum(enumValues(AircraftClassId)), profile: AircraftProfile }),
    plannedAt: Instant,
    settings: z.object({
      avoidHubs: z.boolean(),
      allowClosed: z.boolean(),
      allowMilitary: z.boolean(),
      countries: z.array(z.string().length(Bound.countryCode)).max(ApiLimit.maxListItems),
      legMinNm: Distance,
      legMaxNm: Distance,
    }),
    generation: z
      .object({
        // Absent options left out, not undefined (exactOptionalPropertyTypes).
        request: CompleteGeneratorRequest.transform((request) => toGeneratorRequest(request)),
        rank: z.number().int().min(1),
        edited: z.boolean(),
      })
      .nullable(),
    stops: z.array(Stop).min(TourLimit.minStops).max(TourLimit.maxStops),
    legs: z.array(Leg).min(1).max(TourLimit.maxStops),
    rules: z.object({
      legOrder: z.enum(enumValues(LegOrder)),
      fullStop: z.literal(true),
      diversion: DiversionRule,
      teleportDetection: z.boolean(),
      flightRules: z.enum(enumValues(FlightRules)),
      validity: z.object({ from: Instant.nullable(), to: Instant.nullable() }).nullable(),
      allowedAircraft: z
        .object({
          categories: z.array(Name(TourLimit.maxTagLength)).max(ApiLimit.maxListItems),
          icaoTypes: z.array(Ident).max(ApiLimit.maxListItems),
          maxMtowKg: z.number().positive().nullable(),
        })
        .nullable(),
    }),
    sideLoops: z.array(z.unknown()).max(0),
    event: z
      .object({ name: Name(TourLimit.maxNameLength), url: z.url().max(Bound.url).nullable() })
      .nullable(),
    totals: z.object({ totalNm: Distance, flightMinutes: Count, days: Count }),
    score: Score.nullable(),
    warnings: z.array(Warning).max(TourLimit.maxStops * Bound.warningsPerStop),
    provenance: z.object({
      application: Text(ApiLimit.maxTourNameLength),
      sources: z.array(Text(Bound.source)).max(ApiLimit.maxListItems),
      method: Text(TourLimit.maxDescriptionLength).nullable(),
      at: Instant,
    }),
    progress: z.object({
      status: z.enum(enumValues(TourStatus)),
      completedLegs: z.array(Count).max(TourLimit.maxStops),
      legs: z.array(LegResult).max(TourLimit.maxStops).default([]),
      startedAt: Instant.nullable(),
      completedAt: Instant.nullable(),
    }),
    picture: Picture.nullable().optional(),
  })
  .superRefine((tour, context) => {
    // Route continuity: leg n runs from stop n to stop n + 1.
    if (tour.legs.length !== tour.stops.length - 1) {
      context.addIssue({
        code: 'custom',
        path: ['legs'],
        message: `${tour.stops.length} stops make ${tour.stops.length - 1} legs, not ${tour.legs.length}`,
      });
      return;
    }
    tour.legs.forEach((leg, index) => {
      const next = index + 1;
      if (leg.from !== tour.stops[index]?.ident || leg.to !== tour.stops[next]?.ident) {
        context.addIssue({
          code: 'custom',
          path: ['legs', index],
          message: `leg ${next} does not run from stop ${next} to stop ${next + 1}`,
        });
      }
    });
  });

/** Compile-time check: what the schema gives is a `Tour`. */
export const asTour = (parsed: z.output<typeof TourSchema>): Tour => parsed;
