/** Look of the world map (M2): offline Natural Earth layers and airports. */

export const BaseMapUrl = {
  land: '/basemap/land.geojson',
  lakes: '/basemap/lakes.geojson',
  borders: '/basemap/borders.geojson',
} as const;

/** The map under the airports. */
export const BaseMap = {
  /** OpenTopoMap raster tiles: relief, rivers, towns, roads (online). */
  topographic: 'topographic',
  /** OpenStreetMap's own raster tiles: the usual street map (online). */
  street: 'street',
  /** Natural Earth land, lakes and borders shipped with the application (offline). */
  simple: 'simple',
} as const;
export type BaseMap = (typeof BaseMap)[keyof typeof BaseMap];

export const DefaultBaseMap: BaseMap = BaseMap.topographic;

/**
 * OpenTopoMap (opentopomap.org): tiles drawn from OpenStreetMap and SRTM
 * elevation data. Free to use with this attribution; heavy use and bulk
 * downloading are not allowed, so tiles are fetched only as the user views
 * the map, never prefetched.
 */
export const TopoTiles = {
  urls: [
    'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
    'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
    'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
  ],
  tileSize: 256,
  maxZoom: 17,
  attribution:
    'Map data: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM · Map style: © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
} as const;

/**
 * OpenStreetMap's standard tiles (tile.openstreetmap.org). Its tile usage
 * policy allows an application's interactive map with this attribution;
 * no bulk downloading or prefetching, so tiles come only as the user views.
 */
export const StreetTiles = {
  urls: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
  tileSize: 256,
  maxZoom: 19,
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
} as const;

export const MapColor = {
  ocean: '#cfe3ef',
  land: '#f4f1ea',
  lakes: '#cfe3ef',
  borders: '#9a8f86',
  cluster: '#3b6ea8',
  clusterStroke: '#ffffff',
  clusterText: '#ffffff',
  land_airport: '#2f5f9e',
  seaplane: '#178a8a',
  heliport: '#7a4ca0',
  closed: '#9a9a9a',
  installed: '#1f9d55',
  /** Scenery downloaded, not installed. */
  toInstall: '#f2b705',
  stroke: '#ffffff',
  selected: '#e0662b',
  labelText: '#1f2933',
  labelHalo: '#ffffff',
  /** The GPS course line: magenta, as on the moving maps in the cockpit. */
  route: '#c2187a',
  alternate: '#5f3dc4',
  /** A recorded flight's track, and where it broke a rule. */
  track: '#1f2933',
  brokenRule: '#d62828',
  replay: '#f4a261',
  offRoute: '#f77f00',
  replayGap: '#adb5bd',
  /** What an opened leg passes (leg-mark-layers.ts). */
  controlledAirspace: '#2b6cb0',
  restrictedAirspace: '#c53030',
  otherAirspace: '#7b6f9e',
  sight: '#2f855a',
  reportingPoint: '#1a365d',
  /** A grand tour's targets: visited, and still to visit (planned ones take the route colour). */
  targetVisited: '#2f9e44',
  /** A grand tour's part to fly now, apart from its other parts (in the route colour). */
  currentPart: '#f59f00',
  targetRemaining: '#8a96a3',
  /** The country or region a route is limited to (area-layers.ts). */
  areaLimit: '#7c2d12',
  /** An area being drawn for a grand tour (draw-layers.ts). */
  drawnArea: '#b7791f',
} as const;

/** An area being drawn on the map. */
export const DrawStyle = {
  fillOpacity: 0.15,
  lineWidth: 2.4,
  cornerRadius: 5,
  cornerStroke: 2,
} as const;

/** The area a route is limited to, on the map. */
export const AreaStyle = {
  fillOpacity: 0.12,
  lineWidth: 2.4,
  dash: [3, 1.5] as readonly number[],
} as const;

/** What an opened leg passes, on the map. */
export const LegMarkStyle = {
  airspaceOpacity: 0.12,
  airspaceLineWidth: 1.2,
  sightRadius: 4,
  pointRadius: 4,
  strokeWidth: 1.5,
  labelSize: 11,
  labelOffset: [0.8, 0] as [number, number],
  /** Names appear from this zoom: a whole tour would be a blur of them. */
  labelMinZoom: 9,
} as const;

/** A recorded flight on the map (Phase 3). */
export const TrackStyle = {
  lineWidth: 3,
  brokenWidth: 7,
  offRouteWidth: 5,
  replayRadius: 7,
  replayStrokeWidth: 2,
  /** The coloured track over a dark casing this much wider. */
  casingWidth: 5,
  /** The track in at most this many pieces, each coloured by its height. */
  colourPieces: 400,
} as const;

/**
 * The track's colour by height (plan, section 22, ideas from AiROGUIDE,
 * item 7): 0 the flight's lowest, 1 its highest. The replay's altitude
 * profile is filled with the same colours.
 */
export const AltitudeRamp = [
  { level: 0, color: '#2a9d8f' },
  { level: 0.35, color: '#8ab17d' },
  { level: 0.7, color: '#e9c46a' },
  { level: 1, color: '#e76f51' },
] as const;

/** A route candidate on the map (M3). */
export const RouteStyle = {
  lineWidth: 3,
  stopRadius: 6,
  stopStrokeWidth: 2,
  alternateRadius: 7,
  alternateStrokeWidth: 2,
  /** A grand tour's target airport. */
  targetRadius: 5,

  labelSize: 13,
  labelHaloWidth: 2,
  labelOffset: [0.9, 0] as [number, number],
  /** Room around a fitted route; more at the bottom, where the legend sits. */
  fitPadding: { top: 50, right: 60, bottom: 110, left: 60 },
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
  /** Hover tooltip: wait this long before asking the server for the name. */
  hoverDelayMs: 120,
  hoverOffsetPixels: 8,
} as const;

/**
 * Labels. The map ships no font glyphs: with no `glyphs` URL in the style,
 * MapLibre draws every character with the browser's own fonts (TinySDF), so
 * the stack below is a CSS font-family list, Cyrillic included.
 */
export const MapLabel = {
  fontStack: ['Segoe UI', 'Noto Sans', 'sans-serif'],
  clusterTextSize: 11,
  identTextSize: 11,
  /** Airport idents appear from this zoom (clusters have dissolved by then). */
  identMinZoom: 8,
  /** Ident to the right of its circle, in ems. */
  identOffset: [0.7, 0] as [number, number],
  haloWidth: 1.4,
} as const;

/** The map's frame-rate check (frame-rate.ts). */
export const FrameRateCheck = {
  /** The plan's target, frames a second. */
  targetFps: 50,
  /** The slow figure: the frame time 95 % of the frames are faster than. */
  slowShare: 0.95,
} as const;

interface CameraStep {
  readonly center: readonly [number, number];
  readonly zoom: number;
  readonly durationMs: number;
}

/** Europe, across to the United States (most airports), into Chicago and New York, out again. */
export const FrameRatePath: readonly CameraStep[] = [
  { center: [15, 50], zoom: 2, durationMs: 0 },
  { center: [15, 50], zoom: 5, durationMs: 2000 },
  { center: [-90, 40], zoom: 4, durationMs: 3000 },
  { center: [-87.9, 41.9], zoom: 8, durationMs: 2000 },
  { center: [-74, 40.7], zoom: 8, durationMs: 2000 },
  { center: [0, 30], zoom: 2, durationMs: 2000 },
];
