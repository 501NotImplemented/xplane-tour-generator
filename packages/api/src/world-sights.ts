/**
 * The well-known sights shipped with the application
 * (data/areas/sights.json.gz, scripts/build-sights.mjs), read once in the
 * background: the generator scores sights only once they are there.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { sightIndexOf, type SightIndex, type WorldSights } from '@xtour/core';

export const WorldSightsFile = 'sights.json.gz';

/**
 * Starts reading the first of `folders` that has the file; the getter
 * gives the index once read, undefined before or when there is none.
 */
export function shippedSights(folders: readonly string[]): () => SightIndex | undefined {
  let index: SightIndex | undefined;
  const file = folders
    .map((folder) => path.join(folder, WorldSightsFile))
    .find((candidate) => existsSync(candidate));
  if (file !== undefined) {
    readFile(file)
      .then((bytes) => {
        index = sightIndexOf(JSON.parse(gunzipSync(bytes).toString('utf8')) as WorldSights);
      })
      .catch(() => undefined);
  }
  return () => index;
}
