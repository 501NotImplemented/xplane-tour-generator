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
  LnmRunwayType,
  AircraftClassId,
  RunwayKindName,
  NavPointKind,
  CoverFormat,
  CoverMediaType,
  Evidence,
  LegOutcome,
  StopOrigin,
  StopRole,
  TourFormat,
  TourLimit,
  TourSource,
  TourStatus,
  TourType,
  WarningCode,
  type Tour,
  HybridLimit,
} from '@xtour/core';
import { ApiLimit } from './api.constants';
import { TimetableLimit } from './timetable-library';
import { CompleteGeneratorRequest, HybridSectionSchema, toGeneratorRequest } from './api-inputs';
import { BriefingsSchema, LegBriefingSchema } from './briefing-schema';
import { OriginSchema } from './origin-schema';
import { SceneryListSchema } from './scenery-schema';
import {
  AltitudeFeet,
  cleanText,
  Distance,
  Ident,
  Instant,
  Latitude,
  LegRulesSchema,
  Longitude,
  Name,
  Text,
  TourRulesSchema,
  WaypointSchema,
} from './rule-schema';

export { cleanText };

const enumValues = <T extends Record<string, string>>(values: T) =>
  Object.values(values) as [T[keyof T], ...T[keyof T][]];

/** Bounds of the values: guards against nonsense, not rules. */
const Bound = {
  fullCircle: 360,
  halfCircle: 180,
  countryCode: 2,
  stationName: 200,
  classification: 40,
  source: 500,
  url: 2000,
  profileNm: 5000,
  cruiseKts: 700,
  percent: 100,
  warningsPerStop: 10,
  procedureName: 12,
  approachLabel: 30,
  routePoints: 400,
  routeString: 4000,
} as const;

const Degrees = z.number().min(0).max(Bound.fullCircle);
const Variation = z.number().min(-Bound.halfCircle).max(Bound.halfCircle);
const Count = z.number().int().min(0);
const TimetableText = z.string().trim().min(1).max(TimetableLimit.maxShortText);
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
  runwayKinds: z
    .array(z.enum(enumValues(RunwayKindName)))
    .min(1)
    .max(ApiLimit.maxListItems)
    .optional(),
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

const ProcedureName = z
  .string()
  .regex(/^[A-Za-z0-9-]+$/, 'letters, digits, dashes')
  .max(Bound.procedureName);
const NavIdent = z
  .string()
  .regex(/^[A-Za-z0-9]+$/, 'letters and digits')
  .max(Bound.procedureName);

/** An IFR route (section 22), as navdata gave it. */
const IfrRoute = z.object({
  cycle: z
    .string()
    .regex(/^\d{4}$/)
    .nullable(),
  cruiseFeet: AltitudeFeet,
  departureRunway: ProcedureName.nullable(),
  sid: z.object({ name: ProcedureName, transition: ProcedureName.nullable() }).nullable(),
  points: z
    .array(
      z.object({
        ident: NavIdent,
        region: NavIdent,
        kind: z.enum(enumValues(NavPointKind)),
        latitude: Latitude,
        longitude: Longitude,
        airway: ProcedureName.nullable(),
      }),
    )
    .max(Bound.routePoints),
  star: z.object({ name: ProcedureName, transition: ProcedureName.nullable() }).nullable(),
  arrivalRunway: ProcedureName.nullable(),
  approach: z
    .object({
      name: ProcedureName,
      label: Text(Bound.approachLabel),
      transition: ProcedureName.nullable(),
    })
    .nullable(),
  routeString: Text(Bound.routeString),
  distanceNm: Distance,
  wind: z
    .object({
      departure: Text(Bound.routeString).nullable(),
      arrival: Text(Bound.routeString).nullable(),
    })
    .exactOptional(),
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
  waypoints: z.array(WaypointSchema).max(TourLimit.maxWaypoints),
  rules: LegRulesSchema.nullable(),
  booklet: LegBriefingSchema.nullable(),
  ifr: IfrRoute.exactOptional(),
  positioning: z.boolean().exactOptional(),
  timetable: z
    .object({
      flightNumber: TimetableText.nullable(),
      days: TimetableText.nullable(),
      departs: TimetableText.nullable(),
      arrives: TimetableText.nullable(),
      fare: TimetableText.nullable(),
      aircraft: TimetableText.nullable().exactOptional(),
      currency: TimetableText.nullable(),
    })
    .exactOptional(),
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
  notInXPlane: z.literal(true).exactOptional(),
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
    aircraft: z.object({
      classId: z.enum(enumValues(AircraftClassId)),
      profile: AircraftProfile,
      performance: z
        .object({
          name: Text(TourLimit.maxAuthorLength),
          aircraftType: Text(TourLimit.maxAuthorLength).nullable(),
          fileName: Text(TourLimit.maxAuthorLength).nullable(),
          minRunwayMeters: z.number().positive().nullable(),
          runwayType: z.enum(enumValues(LnmRunwayType)).nullable(),
          cruiseKts: z.number().positive().nullable(),
          readAt: Instant,
        })
        .optional(),
    }),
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
        hybrid: z.array(HybridSectionSchema).min(1).max(HybridLimit.maxSections).optional(),
        hybridRequests: z
          .array(CompleteGeneratorRequest.transform((request) => toGeneratorRequest(request)))
          .min(1)
          .max(HybridLimit.maxOtherRuns)
          .optional(),
      })
      .nullable(),
    stops: z.array(Stop).min(TourLimit.minStops).max(TourLimit.maxStops),
    legs: z.array(Leg).min(1).max(TourLimit.maxStops),
    rules: TourRulesSchema,
    sideLoops: z.array(z.unknown()).max(0),
    event: z
      .object({
        name: Name(TourLimit.maxNameLength),
        url: z.url().max(Bound.url).nullable(),
        startDate: z.iso.date().exactOptional(),
        endDate: z.iso.date().exactOptional(),
        arrivalUrl: z.url().max(Bound.url).exactOptional(),
      })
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
    cover: z
      .object({
        mediaType: z.enum(enumValues(CoverMediaType)),
        version: z.string().regex(/^[0-9a-f]{16}$/),
        credit: Text(CoverFormat.maxCreditLength),
      })
      .nullable()
      .optional(),
    origin: OriginSchema.optional(),
    sourceFolder: z.string().max(ApiLimit.maxPathLength).optional(),
    briefings: BriefingsSchema.optional(),
    scenery: SceneryListSchema.optional(),
    testFly: z
      .object({
        startedAt: Instant,
        legs: z.array(LegResult).max(TourLimit.maxStops),
      })
      .nullable()
      .optional(),
    reviewed: z.boolean().optional(),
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
