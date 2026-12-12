/**
 * A route candidate on the map (M3): the legs as a line, the stops numbered
 * in flying order, and each leg's alternates as hollow rings. The layers sit
 * over the airports, so a route stays readable among thousands of points.
 */
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection, LineString, Point } from 'geojson';
import { GrandTargetStatus, type IfrRoute, type RouteLeg } from '@xtour/core';

/** What the map draws: airports in order, legs with their alternates (a candidate or a tour). */
export interface DrawnRoute {
  readonly airports: readonly {
    readonly ident: string;
    readonly name: string;
    readonly latitude: number;
    readonly longitude: number;
  }[];
  /**
   * A leg with an IFR route is drawn along its points (section 22); else
   * through its waypoints, so a loop out of one airport shows where it goes.
   */
  readonly legs: readonly (Pick<RouteLeg, 'alternates'> & {
    readonly ifr?: Pick<IfrRoute, 'points'>;
    readonly waypoints?: readonly { readonly latitude: number; readonly longitude: number }[];
  })[];
  /**
   * The route can be changed from the map (an open tour): the popup of a
   * selected airport offers to add it, or to remove it when it is a stop.
   */
  readonly edit?: RouteEditing;
  /** Countries ("UA") or regions ("UA-46") the route is limited to: their outlines are drawn. */
  readonly areas?: readonly string[];
  /** What the route belongs to (a tour's id): a changed route of the same keeps the map's view. */
  readonly key?: string;
  /** A grand tour's target airports, coloured by status (visited, planned, remaining). */
  /**
   * A network (an airline's routes): each pair of airports drawn as its own
   * line instead of one line through the airports in order.
   */
  readonly segments?: readonly (readonly [string, string])[];
  /** Network lines already flown (an airline tour's progress), drawn in the visited colour. */
  readonly doneSegments?: readonly (readonly [string, string])[];
  readonly targets?: readonly {
    readonly ident: string;
    readonly latitude: number;
    readonly longitude: number;
    readonly status: GrandTargetStatus;
  }[];
  /**
   * The rest of a grand tour around the part drawn: each other part as a
   * line through its airports, [longitude, latitude], flown ones done. With
   * it, the part drawn is in the current-part colour.
   */
  readonly context?: readonly {
    readonly points: readonly (readonly [number, number])[];
    readonly done: boolean;
  }[];
}
import { MapColor, MapLabel, RouteStyle } from './map.constants';

export interface RouteEditing {
  /** Whether the airport can be removed from the route. */
  readonly canRemove: (ident: string) => boolean;
  readonly add: (airport: { ident: string; latitude: number; longitude: number }) => void;
  readonly remove: (ident: string) => void;
}

export const RouteSourceId = {
  line: 'route-line',
  stops: 'route-stops',
  alternates: 'route-alternates',
  targets: 'route-targets',
  context: 'route-context',
} as const;

export const RouteLayerId = {
  context: 'route-context',
  targets: 'route-targets',
  line: 'route-line',
  alternates: 'route-alternates',
  stops: 'route-stops',
  stopLabels: 'route-stop-labels',
} as const;

export interface RouteFeatures {
  readonly line: FeatureCollection<LineString>;
  readonly stops: FeatureCollection<Point, { label: string; ident: string }>;
  readonly alternates: FeatureCollection<Point, { ident: string }>;
  readonly targets: FeatureCollection<Point, { ident: string; status: GrandTargetStatus }>;
  readonly context: FeatureCollection<LineString, { done: boolean }>;
}

const empty = <G extends LineString | Point, P>(): FeatureCollection<G, P> => ({
  type: 'FeatureCollection',
  features: [],
});

const FullTurn = 360;
const HalfTurn = 180;

/**
 * A line's points with each longitude within half a turn of the one before
 * (beyond ±180 where it must be): a leg over the date line, Petropavlovsk
 * to Adak, crosses the Pacific instead of every continent the other way.
 */
export function acrossDateLine(line: readonly (readonly number[])[]): number[][] {
  const result: number[][] = [];
  for (const point of line) {
    const [longitude = 0, latitude = 0] = point;
    const before = result.at(-1)?.[0];
    let unwrapped = longitude;
    if (before !== undefined) {
      while (unwrapped - before > HalfTurn) unwrapped -= FullTurn;
      while (before - unwrapped > HalfTurn) unwrapped += FullTurn;
    }
    result.push([unwrapped, latitude]);
  }
  return result;
}

/**
 * The candidate as GeoJSON. Stops are numbered from 0 (the departure); a
 * loop's return to its base is not a new stop, so the base keeps "0".
 * Alternates already on the route, or listed for two legs, appear once.
 */
export function routeFeatures(candidate: DrawnRoute | undefined): RouteFeatures {
  if (candidate === undefined) {
    return {
      line: empty(),
      stops: empty(),
      alternates: empty(),
      targets: empty(),
      context: empty(),
    };
  }
  const where = new Map(
    candidate.airports.map((airport) => [airport.ident, [airport.longitude, airport.latitude]]),
  );
  const lineOf = ([from, to]: readonly [string, string]) => {
    const a = where.get(from);
    const b = where.get(to);
    return a === undefined || b === undefined ? [] : [acrossDateLine([a, b])];
  };
  const network = candidate.segments?.flatMap(lineOf);
  const done = (candidate.doneSegments ?? []).flatMap(lineOf);
  const coordinates = acrossDateLine(
    candidate.airports.flatMap((airport, index) => [
      [airport.longitude, airport.latitude],
      ...(candidate.legs[index]?.ifr?.points ?? candidate.legs[index]?.waypoints ?? []).map(
        (point) => [point.longitude, point.latitude],
      ),
    ]),
  );
  const seen = new Set<string>();
  const stops: RouteFeatures['stops']['features'] = [];
  candidate.airports.forEach((airport, index) => {
    if (seen.has(airport.ident)) return;
    seen.add(airport.ident);
    stops.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [airport.longitude, airport.latitude] },
      properties: {
        label: network === undefined ? `${index} ${airport.ident}` : airport.ident,
        ident: airport.ident,
      },
    });
  });
  const alternates: RouteFeatures['alternates']['features'] = [];
  for (const leg of candidate.legs) {
    for (const alternate of leg.alternates) {
      if (seen.has(alternate.ident)) continue;
      seen.add(alternate.ident);
      alternates.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [alternate.longitude, alternate.latitude] },
        properties: { ident: alternate.ident },
      });
    }
  }
  return {
    line: {
      type: 'FeatureCollection',
      features: [
        ...(network ?? [coordinates]).map((line) => ({
          type: 'Feature' as const,
          geometry: { type: 'LineString' as const, coordinates: line },
          properties: { done: false, current: candidate.context !== undefined },
        })),
        ...done.map((line) => ({
          type: 'Feature' as const,
          geometry: { type: 'LineString' as const, coordinates: line },
          properties: { done: true },
        })),
      ],
    },
    stops: { type: 'FeatureCollection', features: stops },
    alternates: { type: 'FeatureCollection', features: alternates },
    targets: {
      type: 'FeatureCollection',
      features: (candidate.targets ?? []).map((target) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [target.longitude, target.latitude] },
        properties: { ident: target.ident, status: target.status },
      })),
    },
    context: {
      type: 'FeatureCollection',
      features: (candidate.context ?? [])
        .filter((part) => part.points.length > 1)
        .map((part) => ({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: acrossDateLine(part.points) },
          properties: { done: part.done },
        })),
    },
  };
}

/** West, south, east and north of the route and its alternates. */
export function routeBounds(features: RouteFeatures): LngLatBoundsLike | undefined {
  const points = [
    ...features.stops.features,
    ...features.alternates.features,
    ...features.targets.features,
  ].map((feature) => feature.geometry.coordinates);
  // The whole grand tour is in view, not only the part drawn.
  for (const line of features.context.features) points.push(...line.geometry.coordinates);
  if (points.length === 0) return undefined;
  const longitudes = points.map(([longitude]) => longitude as number);
  const latitudes = points.map(([, latitude]) => latitude as number);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

export function addRouteLayers(map: MapLibreMap): void {
  for (const id of Object.values(RouteSourceId)) {
    map.addSource(id, { type: 'geojson', data: empty() });
  }
  map.addLayer({
    id: RouteLayerId.context,
    type: 'line',
    source: RouteSourceId.context,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['case', ['get', 'done'], MapColor.targetVisited, MapColor.route],
      'line-width': RouteStyle.lineWidth,
    },
  });
  map.addLayer({
    id: RouteLayerId.targets,
    type: 'circle',
    source: RouteSourceId.targets,
    paint: {
      'circle-color': [
        'match',
        ['get', 'status'],
        GrandTargetStatus.visited,
        MapColor.targetVisited,
        GrandTargetStatus.planned,
        MapColor.route,
        MapColor.targetRemaining,
      ],
      'circle-radius': RouteStyle.targetRadius,
      'circle-stroke-color': MapColor.stroke,
      'circle-stroke-width': RouteStyle.alternateStrokeWidth,
    },
  });
  map.addLayer({
    id: RouteLayerId.line,
    type: 'line',
    source: RouteSourceId.line,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': [
        'case',
        ['get', 'done'],
        MapColor.targetVisited,
        ['==', ['get', 'current'], true],
        MapColor.currentPart,
        MapColor.route,
      ],
      'line-width': RouteStyle.lineWidth,
    },
  });
  map.addLayer({
    id: RouteLayerId.alternates,
    type: 'circle',
    source: RouteSourceId.alternates,
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-radius': RouteStyle.alternateRadius,
      'circle-stroke-color': MapColor.alternate,
      'circle-stroke-width': RouteStyle.alternateStrokeWidth,
    },
  });
  map.addLayer({
    id: RouteLayerId.stops,
    type: 'circle',
    source: RouteSourceId.stops,
    paint: {
      'circle-color': MapColor.route,
      'circle-radius': RouteStyle.stopRadius,
      'circle-stroke-color': MapColor.stroke,
      'circle-stroke-width': RouteStyle.stopStrokeWidth,
    },
  });
  map.addLayer({
    id: RouteLayerId.stopLabels,
    type: 'symbol',
    source: RouteSourceId.stops,
    layout: {
      'text-field': ['get', 'label'],
      'text-font': [...MapLabel.fontStack],
      'text-size': RouteStyle.labelSize,
      'text-anchor': 'left',
      'text-offset': RouteStyle.labelOffset,
      'text-allow-overlap': true,
    },
    paint: {
      'text-color': MapColor.labelText,
      'text-halo-color': MapColor.labelHalo,
      'text-halo-width': RouteStyle.labelHaloWidth,
    },
  });
}

/** Shows the candidate (or clears the route) and fits the view to it. */
export function setRoute(
  map: MapLibreMap,
  candidate: DrawnRoute | undefined,
  animate = true,
  fit = true,
): void {
  const features = routeFeatures(candidate);
  map.getSource<GeoJSONSource>(RouteSourceId.line)?.setData(features.line);
  map.getSource<GeoJSONSource>(RouteSourceId.stops)?.setData(features.stops);
  map.getSource<GeoJSONSource>(RouteSourceId.alternates)?.setData(features.alternates);
  map.getSource<GeoJSONSource>(RouteSourceId.targets)?.setData(features.targets);
  map.getSource<GeoJSONSource>(RouteSourceId.context)?.setData(features.context);
  const bounds = routeBounds(features);
  if (fit && bounds !== undefined)
    map.fitBounds(bounds, { padding: RouteStyle.fitPadding, animate });
}
