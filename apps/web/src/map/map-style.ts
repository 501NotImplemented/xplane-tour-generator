/**
 * The map's style: the offline Natural Earth base layers, OpenTopoMap's
 * topographic tiles over them (online, switchable; where tiles do not load,
 * Natural Earth shows through), and the airport
 * layers added once the base has loaded (clusters with their counts, airport
 * circles with their idents, and the ring around the selected airport).
 */
import type { ExpressionSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import {
  BaseMap,
  BaseMapUrl,
  MapColor,
  MapLabel,
  MapView,
  StreetTiles,
  TopoTiles,
} from './map.constants';

export const SourceId = {
  land: 'land',
  lakes: 'lakes',
  borders: 'borders',
  topo: 'topo',
  street: 'street',
  airports: 'airports',
  selected: 'airport-selected',
} as const;

export const LayerId = {
  topo: 'topo',
  street: 'street',
  clusters: 'airport-clusters',
  clusterCounts: 'airport-cluster-counts',
  airports: 'airport-points',
  idents: 'airport-idents',
  selected: 'airport-selected',
} as const;

/** Properties of one airport feature, from AirportMapPoint. */
export const AirportProperty = {
  ident: 'ident',
  kind: 'kind',
  runway: 'runway',
  closed: 'closed',
  installed: 'installed',
  toInstall: 'toInstall',
} as const;

export function baseStyle(baseMap: BaseMap): StyleSpecification {
  return {
    version: 8,
    sources: {
      [SourceId.land]: { type: 'geojson', data: BaseMapUrl.land },
      [SourceId.lakes]: { type: 'geojson', data: BaseMapUrl.lakes },
      [SourceId.borders]: { type: 'geojson', data: BaseMapUrl.borders },
      [SourceId.topo]: {
        type: 'raster',
        tiles: [...TopoTiles.urls],
        tileSize: TopoTiles.tileSize,
        maxzoom: TopoTiles.maxZoom,
        attribution: TopoTiles.attribution,
      },
      [SourceId.street]: {
        type: 'raster',
        tiles: [...StreetTiles.urls],
        tileSize: StreetTiles.tileSize,
        maxzoom: StreetTiles.maxZoom,
        attribution: StreetTiles.attribution,
      },
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': MapColor.ocean } },
      { id: 'land', type: 'fill', source: SourceId.land, paint: { 'fill-color': MapColor.land } },
      {
        id: 'lakes',
        type: 'fill',
        source: SourceId.lakes,
        paint: { 'fill-color': MapColor.lakes },
      },
      {
        id: 'borders',
        type: 'line',
        source: SourceId.borders,
        paint: { 'line-color': MapColor.borders, 'line-width': MapView.bordersWidth },
      },
      {
        id: LayerId.topo,
        type: 'raster',
        source: SourceId.topo,
        layout: { visibility: tilesVisibility(baseMap, BaseMap.topographic) },
      },
      {
        id: LayerId.street,
        type: 'raster',
        source: SourceId.street,
        layout: { visibility: tilesVisibility(baseMap, BaseMap.street) },
      },
    ],
  };
}

/** A layer of online tiles shows only on its own base map. */
function tilesVisibility(baseMap: BaseMap, own: BaseMap): 'visible' | 'none' {
  return baseMap === own ? 'visible' : 'none';
}

/** Switches between the online tiles (topographic, street) and the offline Natural Earth map. */
export function setBaseMap(map: MapLibreMap, baseMap: BaseMap): void {
  const tiles = [
    [LayerId.topo, BaseMap.topographic],
    [LayerId.street, BaseMap.street],
  ] as const;
  for (const [layer, own] of tiles) {
    if (map.getLayer(layer))
      map.setLayoutProperty(layer, 'visibility', tilesVisibility(baseMap, own));
  }
}

/** The number of airports in a cluster, grouped the way the language writes numbers. */
export function clusterCountText(locale: string): ExpressionSpecification {
  return ['number-format', ['get', 'point_count'], { locale }];
}

const isCluster: ExpressionSpecification = ['has', 'point_count'];
const isAirport: ExpressionSpecification = ['!', isCluster];
const runwayMeters: ExpressionSpecification = ['coalesce', ['get', AirportProperty.runway], 0];
const isInstalled: ExpressionSpecification = ['==', ['get', AirportProperty.installed], true];
const isToInstall: ExpressionSpecification = ['==', ['get', AirportProperty.toInstall], true];

export function addAirportLayers(map: MapLibreMap, locale: string): void {
  map.addSource(SourceId.airports, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: MapView.clusterMaxZoom,
    clusterRadius: MapView.clusterRadiusPixels,
  });
  map.addSource(SourceId.selected, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
  const [steps100, steps1000, steps10000] = MapView.clusterCountSteps;
  map.addLayer({
    id: LayerId.clusters,
    type: 'circle',
    source: SourceId.airports,
    filter: isCluster,
    paint: {
      'circle-color': MapColor.cluster,
      'circle-opacity': 0.8,
      'circle-stroke-color': MapColor.clusterStroke,
      'circle-stroke-width': MapView.airportStrokeWidth,
      'circle-radius': [
        'step',
        ['get', 'point_count'],
        MapView.clusterRadius.base,
        steps100,
        MapView.clusterRadius.at100,
        steps1000,
        MapView.clusterRadius.at1000,
        steps10000,
        MapView.clusterRadius.at10000,
      ],
    },
  });
  map.addLayer({
    id: LayerId.clusterCounts,
    type: 'symbol',
    source: SourceId.airports,
    filter: isCluster,
    layout: {
      'text-field': clusterCountText(locale),
      'text-font': [...MapLabel.fontStack],
      'text-size': MapLabel.clusterTextSize,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': MapColor.clusterText },
  });
  map.addLayer({
    id: LayerId.airports,
    type: 'circle',
    source: SourceId.airports,
    filter: isAirport,
    paint: {
      'circle-color': [
        'case',
        ['==', ['get', AirportProperty.closed], true],
        MapColor.closed,
        ['==', ['get', AirportProperty.kind], 'heliport'],
        MapColor.heliport,
        ['==', ['get', AirportProperty.kind], 'seaplane-base'],
        MapColor.seaplane,
        MapColor.land_airport,
      ],
      'circle-radius': [
        'step',
        runwayMeters,
        MapView.airportRadius.small,
        MapView.runwaySteps.medium,
        MapView.airportRadius.medium,
        MapView.runwaySteps.large,
        MapView.airportRadius.large,
      ],
      'circle-stroke-color': [
        'case',
        isInstalled,
        MapColor.installed,
        isToInstall,
        MapColor.toInstall,
        MapColor.stroke,
      ],
      'circle-stroke-width': [
        'case',
        ['any', isInstalled, isToInstall],
        MapView.installedStrokeWidth,
        MapView.airportStrokeWidth,
      ],
    },
  });
  // Idents where there is room for them, longest runway first.
  map.addLayer({
    id: LayerId.idents,
    type: 'symbol',
    source: SourceId.airports,
    filter: isAirport,
    minzoom: MapLabel.identMinZoom,
    layout: {
      'text-field': ['get', AirportProperty.ident],
      'text-font': [...MapLabel.fontStack],
      'text-size': MapLabel.identTextSize,
      'text-anchor': 'left',
      'text-offset': MapLabel.identOffset,
      'symbol-sort-key': ['-', 0, runwayMeters],
    },
    paint: {
      'text-color': MapColor.labelText,
      'text-halo-color': MapColor.labelHalo,
      'text-halo-width': MapLabel.haloWidth,
    },
  });
  map.addLayer({
    id: LayerId.selected,
    type: 'circle',
    source: SourceId.selected,
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-radius': MapView.selectedRadius,
      'circle-stroke-color': MapColor.selected,
      'circle-stroke-width': MapView.selectedStrokeWidth,
    },
  });
}
