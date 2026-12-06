/**
 * The area a route is limited to (M2): the outline of each country or
 * region, a dashed line over a faint tint, under the airports and the route.
 */
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { AreaOutline } from '@xtour/core';
import { AreaStyle, MapColor } from './map.constants';

const AreaSourceId = 'area-limit';
export const AreaLayerId = {
  fill: 'area-limit-fill',
  line: 'area-limit-line',
} as const;

/** Before the first of these layers when it exists: the areas lie under it. */
export function addAreaLayers(map: MapLibreMap, beneath?: string): void {
  map.addSource(AreaSourceId, { type: 'geojson', data: areaCollection([]) });
  const before = beneath !== undefined && map.getLayer(beneath) !== undefined ? beneath : undefined;
  map.addLayer(
    {
      id: AreaLayerId.fill,
      type: 'fill',
      source: AreaSourceId,
      paint: { 'fill-color': MapColor.areaLimit, 'fill-opacity': AreaStyle.fillOpacity },
    },
    before,
  );
  map.addLayer(
    {
      id: AreaLayerId.line,
      type: 'line',
      source: AreaSourceId,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': MapColor.areaLimit,
        'line-width': AreaStyle.lineWidth,
        'line-dasharray': [...AreaStyle.dash],
      },
    },
    before,
  );
}

export function setAreas(map: MapLibreMap, outlines: readonly AreaOutline[]): void {
  map.getSource<GeoJSONSource>(AreaSourceId)?.setData(areaCollection(outlines));
}

export function areaCollection(outlines: readonly AreaOutline[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: outlines.map((outline) => ({
      type: 'Feature',
      properties: { code: outline.code, name: outline.name },
      geometry: {
        type: 'MultiPolygon',
        coordinates: outline.polygons.map((polygon) =>
          polygon.map((ring) => ring.map(([longitude, latitude]) => [longitude, latitude])),
        ),
      },
    })),
  };
}
