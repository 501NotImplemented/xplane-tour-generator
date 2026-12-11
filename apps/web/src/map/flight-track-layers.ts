/**
 * A recorded flight on the map (Phase 3): its track as a thin line, and
 * over it in red each part of the track that broke a rule of its leg
 * (`RuleResult.segment`), so a failed leg shows where it went wrong.
 */
import type { GeoJSONSource, LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl';
import type { FeatureCollection, LineString, Point } from 'geojson';
import {
  RuleOutcome,
  TrackPointField,
  type FlightRecord,
  type ReplayPoint,
  type TrackPoint,
  type TrackSegment,
} from '@xtour/core';
import { AltitudeRamp, MapColor, RouteStyle, TrackStyle } from './map.constants';

export const TrackSourceId = {
  track: 'flight-track',
  broken: 'flight-track-broken',
  offRoute: 'flight-track-off-route',
  replay: 'flight-replay',
} as const;
/** A line needs two points. */
const LinePoints = 2;

export const TrackLayerId = {
  track: 'flight-track',
  casing: 'flight-track-casing',
  broken: 'flight-track-broken',
  offRoute: 'flight-track-off-route',
  replay: 'flight-replay',
} as const;

export interface TrackFeatures {
  /** The track in pieces; `level` is the piece's height, 0 the flight's lowest, 1 its highest. */
  readonly track: FeatureCollection<LineString, { level: number }>;
  /** One line per broken rule, with the rule's name. */
  readonly broken: FeatureCollection<LineString, { rule: string }>;
}

const empty = <P>(): FeatureCollection<LineString, P> => ({
  type: 'FeatureCollection',
  features: [],
});

const coordinate = (point: TrackPoint): [number, number] => [
  point[TrackPointField.longitude],
  point[TrackPointField.latitude],
];

/** The track points of a segment, with the points around it so even a moment shows. */
export function segmentPoints(track: readonly TrackPoint[], segment: TrackSegment): TrackPoint[] {
  const at = (point: TrackPoint) => point[TrackPointField.secondsSinceStart];
  let first = track.findIndex((point) => at(point) >= segment.fromSeconds);
  if (first === -1) return [];
  let last = first;
  while (last + 1 < track.length && at(track[last + 1] as TrackPoint) <= segment.toSeconds) {
    last += 1;
  }
  // A single point is not a line: take its neighbours.
  if (first === last) {
    first = Math.max(0, first - 1);
    last = Math.min(track.length - 1, last + 1);
  }
  return track.slice(first, last + 1);
}

export function trackFeatures(flight: FlightRecord | undefined): TrackFeatures {
  if (flight === undefined || flight.track.length < LinePoints) {
    return { track: empty(), broken: empty() };
  }
  const broken: TrackFeatures['broken']['features'] = [];
  for (const rule of flight.validation?.rules ?? []) {
    if (rule.outcome !== RuleOutcome.fail || rule.segment === undefined) continue;
    const points = segmentPoints(flight.track, rule.segment);
    if (points.length < LinePoints) continue;
    broken.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: points.map(coordinate) },
      properties: { rule: rule.rule },
    });
  }
  return {
    track: { type: 'FeatureCollection', features: trackPieces(flight.track) },
    broken: { type: 'FeatureCollection', features: broken },
  };
}

/** The track cut in pieces that share their ends, each with its mean height in the flight. */
export function trackPieces(
  track: readonly TrackPoint[],
): FeatureCollection<LineString, { level: number }>['features'] {
  const altitude = (point: TrackPoint) => point[TrackPointField.altitudeFeet];
  let lowest = Infinity;
  let highest = -Infinity;
  for (const point of track) {
    lowest = Math.min(lowest, altitude(point));
    highest = Math.max(highest, altitude(point));
  }
  const span = highest - lowest;
  const step = Math.max(1, Math.ceil((track.length - 1) / TrackStyle.colourPieces));
  const pieces: FeatureCollection<LineString, { level: number }>['features'] = [];
  for (let first = 0; first < track.length - 1; first += step) {
    const points = track.slice(first, Math.min(track.length, first + step + 1));
    const mean = points.reduce((sum, point) => sum + altitude(point), 0) / points.length;
    pieces.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: points.map(coordinate) },
      properties: { level: span > 0 ? (mean - lowest) / span : 0 },
    });
  }
  return pieces;
}

/** West, south, east and north of the track. */
export function trackBounds(features: TrackFeatures): LngLatBoundsLike | undefined {
  const points = features.track.features.flatMap((feature) => feature.geometry.coordinates);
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

export function addFlightTrackLayers(map: MapLibreMap): void {
  for (const id of Object.values(TrackSourceId)) {
    map.addSource(id, { type: 'geojson', data: empty() });
  }
  map.addLayer({
    id: TrackLayerId.offRoute,
    type: 'line',
    source: TrackSourceId.offRoute,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': MapColor.offRoute, 'line-width': TrackStyle.offRouteWidth },
  });
  map.addLayer({
    id: TrackLayerId.broken,
    type: 'line',
    source: TrackSourceId.broken,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': MapColor.brokenRule, 'line-width': TrackStyle.brokenWidth },
  });
  map.addLayer({
    id: TrackLayerId.casing,
    type: 'line',
    source: TrackSourceId.track,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': MapColor.track, 'line-width': TrackStyle.casingWidth },
  });
  map.addLayer({
    id: TrackLayerId.track,
    type: 'line',
    source: TrackSourceId.track,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': [
        'interpolate',
        ['linear'],
        ['get', 'level'],
        ...AltitudeRamp.flatMap((stop) => [stop.level, stop.color]),
      ],
      'line-width': TrackStyle.lineWidth,
    },
  });
  map.addLayer({
    id: TrackLayerId.replay,
    type: 'circle',
    source: TrackSourceId.replay,
    paint: {
      'circle-radius': TrackStyle.replayRadius,
      'circle-color': ['case', ['get', 'gap'], MapColor.replayGap, MapColor.replay],
      'circle-stroke-color': MapColor.track,
      'circle-stroke-width': TrackStyle.replayStrokeWidth,
    },
  });
}

/** The replay's aircraft as a map point; none when nothing is replayed. */
export function replayFeatures(
  point: ReplayPoint | undefined,
): FeatureCollection<Point, { gap: boolean }> {
  return {
    type: 'FeatureCollection',
    features:
      point === undefined
        ? []
        : [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [point.longitude, point.latitude] },
              properties: { gap: point.gap },
            },
          ],
  };
}

/** The stretches of the track far off the route (Route Fidelity Score). */
export function offRouteFeatures(
  flight: FlightRecord | undefined,
  segments: readonly TrackSegment[],
): FeatureCollection<LineString> {
  if (flight === undefined) return empty();
  return {
    type: 'FeatureCollection',
    features: segments.flatMap((segment) => {
      const points = segmentPoints(flight.track, segment);
      return points.length < LinePoints
        ? []
        : [
            {
              type: 'Feature' as const,
              geometry: { type: 'LineString' as const, coordinates: points.map(coordinate) },
              properties: {},
            },
          ];
    }),
  };
}

/** Draws the stretches far off the route (or clears them). */
export function setOffRoute(
  map: MapLibreMap,
  flight: FlightRecord | undefined,
  segments: readonly TrackSegment[],
): void {
  map.getSource<GeoJSONSource>(TrackSourceId.offRoute)?.setData(offRouteFeatures(flight, segments));
}

/** Moves the replay's aircraft (or takes it away). */
export function setReplayPoint(map: MapLibreMap, point: ReplayPoint | undefined): void {
  map.getSource<GeoJSONSource>(TrackSourceId.replay)?.setData(replayFeatures(point));
}

/** Shows the flight (or clears it) and fits the view to its track. */
export function setFlightTrack(map: MapLibreMap, flight: FlightRecord | undefined): void {
  const features = trackFeatures(flight);
  map.getSource<GeoJSONSource>(TrackSourceId.track)?.setData(features.track);
  map.getSource<GeoJSONSource>(TrackSourceId.broken)?.setData(features.broken);
  const bounds = trackBounds(features);
  if (bounds !== undefined) map.fitBounds(bounds, { padding: RouteStyle.fitPadding });
}
