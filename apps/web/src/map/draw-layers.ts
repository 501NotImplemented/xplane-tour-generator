/**
 * An area the pilot draws on the map for a grand tour: corners clicked one
 * after another, the outline closed back to the first, over a faint tint.
 */
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { DrawStyle, MapColor } from './map.constants';

const DrawSourceId = 'drawn-area';
const DrawLayerId = {
  fill: 'drawn-area-fill',
  line: 'drawn-area-line',
  corners: 'drawn-area-corners',
} as const;

/** A corner as [longitude, latitude]. */
export type DrawnCorner = readonly [number, number];

/** Corners a polygon needs before it is an area. */
const MinCorners = 3;

export function addDrawLayers(map: MapLibreMap): void {
  map.addSource(DrawSourceId, { type: 'geojson', data: drawnCollection([]) });
  map.addLayer({
    id: DrawLayerId.fill,
    type: 'fill',
    source: DrawSourceId,
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'fill-color': MapColor.drawnArea, 'fill-opacity': DrawStyle.fillOpacity },
  });
  map.addLayer({
    id: DrawLayerId.line,
    type: 'line',
    source: DrawSourceId,
    filter: ['!=', ['geometry-type'], 'Point'],
    layout: { 'line-join': 'round' },
    paint: { 'line-color': MapColor.drawnArea, 'line-width': DrawStyle.lineWidth },
  });
  map.addLayer({
    id: DrawLayerId.corners,
    type: 'circle',
    source: DrawSourceId,
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': DrawStyle.cornerRadius,
      'circle-color': '#ffffff',
      'circle-stroke-color': MapColor.drawnArea,
      'circle-stroke-width': DrawStyle.cornerStroke,
    },
  });
}

export function setDrawnArea(map: MapLibreMap, corners: readonly DrawnCorner[]): void {
  map.getSource<GeoJSONSource>(DrawSourceId)?.setData(drawnCollection(corners));
}

/** The corners as points, and the outline: a line while it has two, a closed polygon from three. */
export function drawnCollection(corners: readonly DrawnCorner[]): GeoJSON.FeatureCollection {
  const points = corners.map((corner): GeoJSON.Feature => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'Point', coordinates: [corner[0], corner[1]] },
  }));
  const ring = corners.map((corner) => [corner[0], corner[1]]);
  const first = ring[0];
  const outline: GeoJSON.Feature[] =
    corners.length >= MinCorners && first !== undefined
      ? [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...ring, first]] },
          },
        ]
      : corners.length > 1
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }]
        : [];
  return { type: 'FeatureCollection', features: [...outline, ...points] };
}
