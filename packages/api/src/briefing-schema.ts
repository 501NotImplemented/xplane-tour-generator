/**
 * The author's briefings as Zod schemas, shared by the tour schema and the
 * update input: Markdown by language code, sanitized like every tour text
 * (no control characters, no HTML tags).
 */
import { z } from 'zod';
import { TourLimit } from '@xtour/core';
import { Text } from './rule-schema';

const LanguageCodeLength = 16;

/** "en", "uk", "pt-BR". */
export const LanguageCode = z
  .string()
  .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'language code such as en or pt-BR')
  .max(LanguageCodeLength);

export const BriefingsSchema = z
  .record(
    LanguageCode,
    z.object({
      title: Text(TourLimit.maxNameLength),
      text: Text(TourLimit.maxBookletLength),
    }),
  )
  .refine((briefings) => Object.keys(briefings).length <= TourLimit.maxBriefingLanguages, {
    message: `at most ${TourLimit.maxBriefingLanguages} languages`,
  });

/** A leg's briefing: Markdown by language code. */
export const LegBriefingSchema = z
  .record(LanguageCode, Text(TourLimit.maxBookletLength))
  .refine((texts) => Object.keys(texts).length <= TourLimit.maxBriefingLanguages, {
    message: `at most ${TourLimit.maxBriefingLanguages} languages`,
  });
