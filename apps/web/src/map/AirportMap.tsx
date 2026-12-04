/**
 * The world map (M2): Natural Earth land, lakes and borders shipped with the
 * application (no tile server), and every airport X-Plane uses as one GPU
 * layer. Zoomed out, airports gather into clusters; a click on a cluster
 * zooms into it, a click on an airport shows its details.
 *
 * The airports follow the filters of the Airports card. A selected airport
 * (from the search list or a click) is highlighted and flown to.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Bundled, MapLibre looks for its worker next to the bundle, where the build
// does not put it: let Vite build the worker and tell MapLibre where it is.
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  AirportMapFlag,
  CommonKey,
  metersToFeet,
  type AirportDetail,
  type AirportMapPoint,
  type AirportSearchFilters,
} from '@xtour/core';
import { api } from '../api-client';
import { BaseMapUrl, MapColor, MapView } from './map.constants';

const SourceId = { land: 'land', lakes: 'lakes', borders: 'borders', airports: 'airports' };
const LayerId = {
  clusters: 'airport-clusters',
  airports: 'airport-points',
  selected: 'airport-selected',
};
maplibregl.setWorkerUrl(mapWorkerUrl);

const Attribution = 'Made with Natural Earth · Airports: X-Plane, OurAirports';

interface AirportMapProps {
  readonly filters: AirportSearchFilters;
  readonly selectedIdent: string | undefined;
  readonly onSelect: (ident: string) => void;
  /** Reload the airports after each refresh of the database. */
  readonly refreshedAt: string | undefined;
}

export function AirportMap({ filters, selectedIdent, onSelect, refreshedAt }: AirportMapProps) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | undefined>(undefined);
  const popupRef = useRef<maplibregl.Popup | undefined>(undefined);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // Create the map once.
  useEffect(() => {
    if (container.current === null) return undefined;
    const map = new maplibregl.Map({
      container: container.current,
      style: baseStyle(),
      center: MapView.initialCenter,
      zoom: MapView.initialZoom,
      maxZoom: MapView.maxZoom,
      attributionControl: { customAttribution: Attribution, compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => addAirportLayers(map));
    map.on('click', LayerId.clusters, (event: MapLayerMouseEvent) => {
      void zoomIntoCluster(map, event);
    });
    map.on('click', LayerId.airports, (event: MapLayerMouseEvent) => {
      const ident = event.features?.[0]?.properties['ident'];
      if (typeof ident === 'string') onSelectRef.current(ident);
    });
    for (const layer of [LayerId.clusters, LayerId.airports]) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
    }
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = undefined;
    };
  }, []);

  // Load the airports whenever the filters or the data change.
  useEffect(() => {
    const controller = new AbortController();
    void api
      .airportMap(filters, controller.signal)
      .then((points) => whenLoaded(mapRef.current, (map) => setAirports(map, points)))
      .catch(() => undefined); // aborted by the next change
    return () => controller.abort();
  }, [filters, refreshedAt]);

  // Fly to the selected airport and show its details.
  useEffect(() => {
    popupRef.current?.remove();
    const map = mapRef.current;
    if (map === undefined || selectedIdent === undefined) {
      if (map) whenLoaded(map, (loaded) => setSelected(loaded, undefined));
      return undefined;
    }
    let cancelled = false;
    void api.airport(selectedIdent).then((airport) => {
      if (cancelled || airport === undefined) return;
      const at: [number, number] = [airport.longitude, airport.latitude];
      whenLoaded(map, (loaded) => {
        setSelected(loaded, at);
        loaded.flyTo({ center: at, zoom: Math.max(loaded.getZoom(), MapView.flyToZoom) });
        popupRef.current = new maplibregl.Popup({ offset: MapView.selectedRadius })
          .setLngLat(at)
          .setDOMContent(popupContent(airport, t))
          .addTo(loaded);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedIdent, t]);

  return <div className="map" ref={container} aria-label={t(CommonKey.mapTitle)} />;
}

function baseStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      [SourceId.land]: { type: 'geojson', data: BaseMapUrl.land },
      [SourceId.lakes]: { type: 'geojson', data: BaseMapUrl.lakes },
      [SourceId.borders]: { type: 'geojson', data: BaseMapUrl.borders },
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
    ],
  };
}

function addAirportLayers(map: MapLibreMap): void {
  map.addSource(SourceId.airports, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterMaxZoom: MapView.clusterMaxZoom,
    clusterRadius: MapView.clusterRadiusPixels,
  });
  map.addSource(LayerId.selected, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });
  const [steps100, steps1000, steps10000] = MapView.clusterCountSteps;
  // Clusters: circles that grow with the number of airports (no labels: the
  // offline map has no font glyphs yet).
  map.addLayer({
    id: LayerId.clusters,
    type: 'circle',
    source: SourceId.airports,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': MapColor.cluster,
      'circle-opacity': 0.75,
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
    id: LayerId.airports,
    type: 'circle',
    source: SourceId.airports,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': [
        'case',
        ['==', ['get', 'closed'], true],
        MapColor.closed,
        ['==', ['get', 'kind'], 'heliport'],
        MapColor.heliport,
        ['==', ['get', 'kind'], 'seaplane-base'],
        MapColor.seaplane,
        MapColor.land_airport,
      ],
      'circle-radius': [
        'step',
        ['coalesce', ['get', 'runway'], 0],
        MapView.airportRadius.small,
        MapView.runwaySteps.medium,
        MapView.airportRadius.medium,
        MapView.runwaySteps.large,
        MapView.airportRadius.large,
      ],
      'circle-stroke-color': [
        'case',
        ['==', ['get', 'installed'], true],
        MapColor.installed,
        MapColor.stroke,
      ],
      'circle-stroke-width': [
        'case',
        ['==', ['get', 'installed'], true],
        MapView.installedStrokeWidth,
        MapView.airportStrokeWidth,
      ],
    },
  });
  map.addLayer({
    id: LayerId.selected,
    type: 'circle',
    source: LayerId.selected,
    paint: {
      'circle-color': 'rgba(0,0,0,0)',
      'circle-radius': MapView.selectedRadius,
      'circle-stroke-color': MapColor.selected,
      'circle-stroke-width': MapView.selectedStrokeWidth,
    },
  });
}

function setAirports(map: MapLibreMap, points: readonly AirportMapPoint[]): void {
  const source = map.getSource<GeoJSONSource>(SourceId.airports);
  source?.setData({
    type: 'FeatureCollection',
    features: points.map(([ident, longitude, latitude, kind, flags, runway]) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: {
        ident,
        kind,
        runway,
        closed: (flags & AirportMapFlag.closed) !== 0,
        installed: (flags & AirportMapFlag.installed) !== 0,
      },
    })),
  });
}

function setSelected(map: MapLibreMap, at: [number, number] | undefined): void {
  map.getSource<GeoJSONSource>(LayerId.selected)?.setData({
    type: 'FeatureCollection',
    features:
      at === undefined
        ? []
        : [{ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: {} }],
  });
}

async function zoomIntoCluster(map: MapLibreMap, event: MapLayerMouseEvent): Promise<void> {
  const feature = event.features?.[0];
  const clusterId = feature?.properties['cluster_id'];
  if (feature === undefined || typeof clusterId !== 'number') return;
  const source = map.getSource<GeoJSONSource>(SourceId.airports);
  if (source === undefined || feature.geometry.type !== 'Point') return;
  const zoom = await source.getClusterExpansionZoom(clusterId);
  map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom });
}

/** Runs now if the map's style has loaded, otherwise once it has. */
function whenLoaded(map: MapLibreMap | undefined, action: (map: MapLibreMap) => void): void {
  if (map === undefined) return;
  if (map.getSource(SourceId.airports)) action(map);
  else map.once('load', () => action(map));
}

/** The popup's contents, built as DOM nodes: airport names are data, not markup. */
function popupContent(airport: AirportDetail, t: TFunction): HTMLElement {
  const root = document.createElement('div');
  root.className = 'airport-popup';
  const title = document.createElement('strong');
  title.textContent = `${airport.ident} ${airport.name}`;
  root.append(title);
  const lines = [
    [airport.city, airport.countryName].filter(Boolean).join(', '),
    airport.longestRunwayMeters === null
      ? ''
      : t(CommonKey.mapLongestRunway, {
          feet: Math.round(metersToFeet(airport.longestRunwayMeters)),
        }),
    airport.installedScenery ? t(CommonKey.airportsInstalled) : '',
    airport.closed ? t(CommonKey.airportsClosed) : '',
  ].filter((line) => line !== '');
  for (const line of lines) {
    const paragraph = document.createElement('div');
    paragraph.textContent = line;
    root.append(paragraph);
  }
  return root;
}
