/** Names and limits of tour series (plan, section 13). */
import { AircraftClassId, RouteTopology, StopSurface } from '../generator/generator.constants';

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

/**
 * Series templates shipped with the application (plan, section 13): the
 * form fills in from one; `seed` and `plannedAt` are drawn when the
 * series is previewed. The name is a locale key (`series.presets.<id>`);
 * `name` here is the English one, for the API and MCP.
 */
export const SeriesPresets = [
  {
    /** Grass strips of Ukraine, a loop each from a different field. */
    id: 'ua-grass-loops',
    template: {
      name: 'Grass strips of Ukraine',
      aircraftClass: AircraftClassId.lightPiston,
      topology: RouteTopology.radialLoop,
      stops: 3,
      countries: ['UA'],
      departures: [],
      stopSurface: StopSurface.unpaved,
      sceneryOnly: false,
      clearCustoms: true,
      distinctStops: true,
      skipVisited: false,
      allowClosed: false,
      allowMilitary: false,
    },
  },
  {
    /** Short hops around Lviv: loops within 120 NM of UKLL. */
    id: 'lviv-weekends',
    template: {
      name: 'Weekends around Lviv',
      aircraftClass: AircraftClassId.lightPiston,
      topology: RouteTopology.radialLoop,
      stops: 2,
      countries: [],
      base: 'UKLL',
      radiusNm: 120,
      departures: ['UKLL'],
      sceneryOnly: false,
      clearCustoms: true,
      distinctStops: true,
      skipVisited: false,
      allowClosed: false,
      allowMilitary: false,
    },
  },
  {
    /** A regional turboprop across Poland, paved airports, one way each. */
    id: 'pl-regional-routes',
    template: {
      name: 'Regional routes of Poland',
      aircraftClass: AircraftClassId.regionalTurboprop,
      topology: RouteTopology.pointToPoint,
      stops: 2,
      countries: ['PL'],
      departures: [],
      stopSurface: StopSurface.paved,
      sceneryOnly: false,
      clearCustoms: true,
      distinctStops: true,
      skipVisited: false,
      allowClosed: false,
      allowMilitary: false,
    },
  },
] as const;
export type SeriesPreset = (typeof SeriesPresets)[number];
