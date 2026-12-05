/** Names and limits of tour series (plan, section 13). */

export const SeriesFormat = {
  name: 'xtour-series',
  version: 1,
  /** Beside the tours folder, in the application's data folder. */
  folder: 'series',
  fileExtension: '.json',
  trashFolder: 'trash',
} as const;

export const SeriesLimit = {
  /** Tours made in one go. */
  minTours: 1,
  maxTours: 50,
  defaultTours: 10,
  /** Tours a series may hold in all, over several goes. */
  maxIndex: 500,
  maxDepartures: 50,
  maxCountries: 5,
  /** The area around a base, NM. */
  maxRadiusNm: 1000,
  /** Departures (and destinations) drawn for one tour before it is given up. */
  drawsPerTour: 4,
  /** Candidates made per tour; the best one is kept. */
  candidatesPerTour: 3,
  maxNameLength: 100,
} as const;
