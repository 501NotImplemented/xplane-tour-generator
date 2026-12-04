/**
 * The body of `POST /api/generator/candidates`, checked with Zod and turned
 * into a GeneratorRequest. A seed may be a number or a text ("alaska-2026");
 * without one the server draws a seed and returns it with the result, so any
 * result can be made again. Without a planned time the route leaves now;
 * the time is returned too (it sets the daylight and the variation).
 */
import { z } from 'zod';
import {
  AircraftClassId,
  GeneratorLimit,
  RouteTopology,
  seedFromText,
  type GeneratorRequest,
} from '@xtour/core';

const MaxIdentLength = 12;
const MaxLegNm = 5000;
const MaxTotalNm = 50_000;
const MaxExcluded = 200;
const CountryCodeLength = 2;
const SeedRange = 0x1_0000_0000;

const Ident = z.string().trim().min(1).max(MaxIdentLength);

export const GeneratorBody = z.object({
  topology: z.enum(Object.values(RouteTopology) as [RouteTopology, ...RouteTopology[]]),
  departure: Ident,
  destination: Ident.optional(),
  stops: z.number().int().min(0).max(GeneratorLimit.maxStops),
  aircraftClass: z.enum(Object.values(AircraftClassId) as [AircraftClassId, ...AircraftClassId[]]),
  legMinNm: z.number().positive().max(MaxLegNm).optional(),
  legMaxNm: z.number().positive().max(MaxLegNm).optional(),
  avoidHubs: z.boolean().optional(),
  allowClosed: z.boolean().optional(),
  allowMilitary: z.boolean().optional(),
  maxTotalNm: z.number().positive().max(MaxTotalNm).optional(),
  maxRadiusNm: z.number().positive().max(MaxLegNm).optional(),
  countries: z.array(z.string().length(CountryCodeLength).toUpperCase()).optional(),
  excluded: z.array(Ident).max(MaxExcluded).optional(),
  candidates: z.number().int().min(1).max(GeneratorLimit.maxCandidates).optional(),
  seed: z.union([z.number().int().nonnegative(), z.string().trim().min(1)]).optional(),
  plannedAt: z.iso.datetime({ offset: true }).optional(),
});
export type GeneratorBody = z.infer<typeof GeneratorBody>;

export function toGeneratorRequest(
  body: GeneratorBody,
  drawSeed: () => number = () => Math.floor(Math.random() * SeedRange),
  now: () => Date = () => new Date(),
): GeneratorRequest {
  const { seed, plannedAt, ...rest } = body;
  // Leave absent options out rather than set to undefined (exactOptionalPropertyTypes).
  const given = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as unknown as Omit<GeneratorRequest, 'seed' | 'plannedAt'>;
  return {
    ...given,
    plannedAt: new Date(plannedAt ?? now()).toISOString(),
    seed: seed === undefined ? drawSeed() : typeof seed === 'string' ? seedFromText(seed) : seed,
  };
}
