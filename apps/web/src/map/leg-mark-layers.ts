/**
 * What the opened legs pass, on the map: the airspaces they cross as
 * tinted areas under the airports, and the sights and VFR reporting
 * points as small marks over the route, named from a closer zoom.
 * Reporting points the AIP makes compulsory are filled; the rest hollow.
 */
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import type { FeatureCollection, Point, Polygon } from 'geojson';
import { AirspaceKind, type AirspaceKind as Kind } from '@xtour/core';
import type { LegMarks } from './leg-marks';
import { LayerId } from './map-style';
import { LegMarkStyle, MapColor, MapLabel } from './map.constants';

export const LegMarkSourceId = {
  airspaces: 'leg-airspaces',
  sights: 'leg-sights',
  points: 'leg-reporting-points',
} as const;

export const LegMarkLayerId = {
  airspaceFill: 'leg-airspace-fill',
  airspaceLine: 'leg-airspace-line',
  sights: 'leg-sights',
  sightLabels: 'leg-sight-labels',
  points: 'leg-reporting-points',
  pointLabels: 'leg-reporting-point-labels',
} as const;

/** How an airspace is coloured: what a VFR pilot must do about it. */
export const AirspaceGroup = {
  /** Needs a clearance or a call. */
  controlled: 'controlled',
  /** Restricted, danger or prohibited: keep out or check it is not active. */
  restricted: 'restricted',
  other: 'other',
} as const;
export type AirspaceGroup = (typeof AirspaceGroup)[keyof typeof AirspaceGroup];

const Controlled: ReadonlySet<Kind> = new Set([
  AirspaceKind.ctr,
  AirspaceKind.tma,
  AirspaceKind.cta,
  AirspaceKind.atz,
  AirspaceKind.matz,
]);
const Restricted: ReadonlySet<Kind> = new Set([
  AirspaceKind.restricted,
  AirspaceKind.danger,
  AirspaceKind.prohibited,
  AirspaceKind.tra,
  AirspaceKind.tsa,
]);

export function airspaceGroup(kind: Kind): AirspaceGroup {
  if (Restricted.has(kind)) return AirspaceGroup.restricted;
  if (Controlled.has(kind)) return AirspaceGroup.controlled;
  return AirspaceGroup.other;
}

export const AirspaceGroupColor: Readonly<Record<AirspaceGroup, string>> = {
  [AirspaceGroup.controlled]: MapColor.controlledAirspace,
  [AirspaceGroup.restricted]: MapColor.restrictedAirspace,
  [AirspaceGroup.other]: MapColor.otherAirspace,
};

export interface LegMarkFeatures {
  readonly airspaces: FeatureCollection<Polygon, { name: string; group: AirspaceGroup }>;
  readonly sights: FeatureCollection<Point, { id: string; name: string }>;
  readonly points: FeatureCollection<Point, { name: string; compulsory: boolean }>;
}

const point = (longitude: number, latitude: number): Point => ({
  type: 'Point',
  coordinates: [longitude, latitude],
});

/** The marks as GeoJSON; one shared by two opened legs is drawn once. */
export function legMarkFeatures(marks: LegMarks): LegMarkFeatures {
  const once = <T>(items: readonly T[], key: (item: T) => string): T[] => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const itemKey = key(item);
      if (seen.has(itemKey)) return false;
      seen.add(itemKey);
      return true;
    });
  };
  return {
    airspaces: {
      type: 'FeatureCollection',
      features: once(marks.airspaces, (airspace) =>
        [airspace.name, airspace.lower.value, airspace.polygon[0]?.join()].join('|'),
      ).map((airspace) => ({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [airspace.polygon.map((corner) => [...corner])],
        },
        properties: { name: airspace.name, group: airspaceGroup(airspace.kind) },
      })),
    },
    sights: {
      type: 'FeatureCollection',
      features: once(marks.sights, (sight) => sight.id).map((sight) => ({
        type: 'Feature',
        geometry: point(sight.longitude, sight.latitude),
        properties: { id: sight.id, name: sight.name },
      })),
    },
    points: {
      type: 'FeatureCollection',
      features: once(marks.points, (vrp) => `${vrp.name}|${vrp.latitude}|${vrp.longitude}`).map(
        (vrp) => ({
          type: 'Feature',
          geometry: point(vrp.longitude, vrp.latitude),
          properties: { name: vrp.name, compulsory: vrp.compulsory },
        }),
      ),
    },
  };
}

const groupColor = (): ExpressionSpecification => [
  'match',
  ['get', 'group'],
  AirspaceGroup.controlled,
  MapColor.controlledAirspace,
  AirspaceGroup.restricted,
  MapColor.restrictedAirspace,
  MapColor.otherAirspace,
];

function labelLayer(id: string, source: string, color: string): SymbolLayerSpecification {
  return {
    id,
    type: 'symbol',
    source,
    minzoom: LegMarkStyle.labelMinZoom,
    layout: {
      'text-field': ['get', 'name'],
      'text-font': [...MapLabel.fontStack],
      'text-size': LegMarkStyle.labelSize,
      'text-anchor': 'left',
      'text-offset': LegMarkStyle.labelOffset,
      'text-optional': true,
    },
    paint: {
      'text-color': color,
      'text-halo-color': MapColor.labelHalo,
      'text-halo-width': MapLabel.haloWidth,
    },
  };
}

export function addLegMarkLayers(map: MapLibreMap): void {
  for (const id of Object.values(LegMarkSourceId)) {
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  }
  // Under the airports: an area should not hide what is in it.
  map.addLayer(
    {
      id: LegMarkLayerId.airspaceFill,
      type: 'fill',
      source: LegMarkSourceId.airspaces,
      paint: { 'fill-color': groupColor(), 'fill-opacity': LegMarkStyle.airspaceOpacity },
    },
    LayerId.clusters,
  );
  map.addLayer(
    {
      id: LegMarkLayerId.airspaceLine,
      type: 'line',
      source: LegMarkSourceId.airspaces,
      paint: { 'line-color': groupColor(), 'line-width': LegMarkStyle.airspaceLineWidth },
    },
    LayerId.clusters,
  );
  map.addLayer({
    id: LegMarkLayerId.sights,
    type: 'circle',
    source: LegMarkSourceId.sights,
    paint: {
      'circle-color': MapColor.sight,
      'circle-radius': LegMarkStyle.sightRadius,
      'circle-stroke-color': MapColor.stroke,
      'circle-stroke-width': LegMarkStyle.strokeWidth,
    },
  });
  map.addLayer({
    id: LegMarkLayerId.points,
    type: 'circle',
    source: LegMarkSourceId.points,
    paint: {
      'circle-color': ['case', ['get', 'compulsory'], MapColor.reportingPoint, MapColor.stroke],
      'circle-radius': LegMarkStyle.pointRadius,
      'circle-stroke-color': MapColor.reportingPoint,
      'circle-stroke-width': LegMarkStyle.strokeWidth,
    },
  });
  map.addLayer(labelLayer(LegMarkLayerId.sightLabels, LegMarkSourceId.sights, MapColor.sight));
  map.addLayer(
    labelLayer(LegMarkLayerId.pointLabels, LegMarkSourceId.points, MapColor.reportingPoint),
  );
}

/** Shows what the opened legs pass; the view stays where it is. */
export function setLegMarks(map: MapLibreMap, marks: LegMarks): void {
  const features = legMarkFeatures(marks);
  map.getSource<GeoJSONSource>(LegMarkSourceId.airspaces)?.setData(features.airspaces);
  map.getSource<GeoJSONSource>(LegMarkSourceId.sights)?.setData(features.sights);
  map.getSource<GeoJSONSource>(LegMarkSourceId.points)?.setData(features.points);
}
