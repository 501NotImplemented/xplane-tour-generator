/**
 * Scenery a tour recommends or requires (TourScenery in the core) as a Zod
 * schema, shared by the tour schema and the update input. Links go only to
 * http and https pages: the list is shown as links in every copy of the tour.
 */
import { z } from 'zod';
import { TourLimit } from '@xtour/core';
import { Ident, Text } from './rule-schema';

const MaxUrlLength = 2000;

export const SceneryListSchema = z
  .array(
    z.object({
      name: Text(TourLimit.maxNameLength)
        .transform((name) => name.trim())
        .pipe(z.string().min(1)),
      url: z.url({ protocol: /^https?$/ }).max(MaxUrlLength),
      ident: Ident.min(1).nullable(),
      payware: z.boolean(),
      required: z.boolean(),
    }),
  )
  .max(TourLimit.maxScenery);
