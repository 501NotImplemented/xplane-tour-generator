/**
 * Where an imported tour came from (TourOrigin in the core) as a Zod
 * schema, shared by the tour schema and the import input. Links go only to
 * http and https pages: the credit is shown as links in every copy.
 */
import { z } from 'zod';
import { Instant, Name, Text } from './rule-schema';

const MaxUrlLength = 2000;
const MaxTextLength = 500;
const WebUrl = z.url({ protocol: /^https?$/ }).max(MaxUrlLength);

export const OriginSchema = z.object({
  site: Name(MaxTextLength),
  url: WebUrl,
  title: Name(MaxTextLength),
  author: Name(MaxTextLength),
  authorUrl: WebUrl.nullable(),
  license: Name(MaxTextLength),
  version: Text(MaxTextLength).nullable(),
  retrievedAt: Instant,
});
