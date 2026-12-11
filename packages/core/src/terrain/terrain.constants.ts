/**
 * The route strip (plan, section 22, ideas from AiROGUIDE, item 8): the
 * ground under a leg, sampled along its great circle.
 */
export const RouteStripLimit = {
  /** Samples at most: one request to the elevation service. */
  maxSamples: 100,
  /** A line needs two. */
  minSamples: 2,
  /** Samples at least this far apart, NM: a short hop needs fewer. */
  minSpacingNm: 0.25,
  /** Legs longer than this get no strip, NM: the samples would miss too much. */
  maxLegNm: 400,
} as const;

/** Where the ground heights come from: Open-Meteo, Copernicus DEM GLO-90. */
export const TerrainSource = {
  name: 'Open-Meteo / Copernicus DEM',
  url: 'https://open-meteo.com/en/docs/elevation-api',
} as const;
