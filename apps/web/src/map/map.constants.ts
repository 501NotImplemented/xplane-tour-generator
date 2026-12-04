/** Look of the world map (M2): offline Natural Earth layers and airports. */

export const BaseMapUrl = {
  land: '/basemap/land.geojson',
  lakes: '/basemap/lakes.geojson',
  borders: '/basemap/borders.geojson',
} as const;

export const MapColor = {
  ocean: '#cfe3ef',
  land: '#f4f1ea',
  lakes: '#cfe3ef',
  borders: '#9a8f86',
  cluster: '#3b6ea8',
  clusterStroke: '#ffffff',
  land_airport: '#2f5f9e',
  seaplane: '#178a8a',
  heliport: '#7a4ca0',
  closed: '#9a9a9a',
  installed: '#1f9d55',
  stroke: '#ffffff',
  selected: '#e0662b',
} as const;

export const MapView = {
  initialCenter: [20, 30] as [number, number],
  initialZoom: 1.6,
  maxZoom: 16,
  /** Clusters stop above this zoom: every airport is drawn on its own. */
  clusterMaxZoom: 7,
  clusterRadiusPixels: 40,
  flyToZoom: 10,
  bordersWidth: 0.6,
  /** Cluster circle radius in pixels by number of airports in it. */
  clusterRadius: { base: 10, at100: 15, at1000: 21, at10000: 28 },
  clusterCountSteps: [100, 1000, 10000] as const,
  /** Airport circle radius in pixels by longest runway in meters. */
  airportRadius: { small: 3, medium: 4.5, large: 6 },
  runwaySteps: { medium: 1200, large: 2500 },
  airportStrokeWidth: 1,
  installedStrokeWidth: 2,
  selectedRadius: 10,
  selectedStrokeWidth: 3,
} as const;
