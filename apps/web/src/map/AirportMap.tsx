/**
 * The world map (M2): Natural Earth land, lakes and borders shipped with the
 * application (no tile server), and every airport X-Plane uses as one GPU
 * layer. Zoomed out, airports gather into clusters that show how many they
 * hold; a click on a cluster zooms into it. Zoomed in, airports carry their
 * idents; resting the pointer on one shows its name, a click selects it.
 *
 * The airports follow the filters of the Airports card. A selected airport
 * (from the search list or a click) is highlighted and flown to.
 *
 * The page loads this module on its own (React.lazy): MapLibre is most of the
 * UI's size, and the rest of the page need not wait for it.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as maplibregl from 'maplibre-gl';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Bundled, MapLibre looks for its worker next to the bundle, where the build
// does not put it: let Vite build the worker and tell MapLibre where it is.
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  AirportMapFlag,
  CommonKey,
  type AirportDetail,
  type AirportMapPoint,
  type AirportSearchFilters,
  type AreaOutline,
  type FlightRecord,
  type GeoBox,
  type ReplayPoint,
  type TrackSegment,
} from '@xtour/core';
import { api } from '../api-client';
import { i18next } from '../i18n';
import { BaseMap, MapView } from './map.constants';
import {
  AirportProperty,
  LayerId,
  SourceId,
  addAirportLayers,
  baseStyle,
  clusterCountText,
  setBaseMap,
} from './map-style';
import { loadBaseMap, saveBaseMap } from './base-map-choice';
import { useLengthUnit } from '../length-unit';
import { AirportInfoDetail, airportInfoElement } from './airport-info';
import { MapLegend } from './MapLegend';
import { addRouteLayers, setRoute } from './route-layers';
import {
  addFlightTrackLayers,
  setFlightTrack,
  setOffRoute,
  setReplayPoint,
} from './flight-track-layers';
import { addLegMarkLayers, LegMarkLayerId, setLegMarks } from './leg-mark-layers';
import { legSightOf, sightWaypointsOf, useLegMarks } from './leg-marks';
import { sightPopupElement } from './sight-popup';
import type { DrawnRoute } from './route-layers';
import { measureFrameRate } from './frame-rate';
import { addAreaLayers, setAreas } from './area-layers';
import { addDrawLayers, setDrawnArea, type DrawnCorner } from './draw-layers';

maplibregl.setWorkerUrl(mapWorkerUrl);

const Attribution = 'Made with Natural Earth · Airports: X-Plane, OurAirports';

export interface AirportMapProps {
  readonly filters: AirportSearchFilters;
  readonly selectedIdent: string | undefined;
  readonly onSelect: (ident: string) => void;
  /** Clears the selection: after a map edit, so the airport can be picked again. */
  readonly onDeselect?: () => void;
  /**
   * Plan a tour from the airport picked: "Depart from here" in its popup;
   * with `hamburger`, "$100 hamburger from here" runs one at once.
   */
  readonly onDepart?: (ident: string, hamburger?: boolean) => void;
  /** Reload the airports after each refresh of the database. */
  readonly refreshedAt: string | undefined;
  /** A route candidate to show, from the generator. */
  readonly route?: DrawnRoute | undefined;
  /** The user's aircraft in X-Plane, while connected. */
  readonly aircraft?: AircraftPosition | undefined;
  /** A recorded flight to show, with the parts that broke a rule. */
  readonly flight?: FlightRecord | undefined;
  /** Where the replayed flight is (Route Replay); undefined: none. */
  readonly replayPoint?: ReplayPoint | undefined;
  /** The flight's stretches far off its route (Route Fidelity Score). */
  readonly offRoute?: readonly TrackSegment[] | undefined;
  /** An area drawn for a grand tour; while `active`, a click adds a corner. */
  readonly drawing?: AreaDrawing | undefined;
  /** Told the part of the world in view, after each move. */
  readonly onView?: (view: GeoBox) => void;
}

export interface AreaDrawing {
  readonly corners: readonly DrawnCorner[];
  readonly active: boolean;
  readonly onAdd: (corner: DrawnCorner) => void;
}

export interface AircraftPosition {
  readonly latitude: number;
  readonly longitude: number;
  readonly headingDegrees: number;
}

export default function AirportMap({
  filters,
  selectedIdent,
  onSelect,
  onDeselect,
  onDepart,
  refreshedAt,
  route,
  aircraft,
  flight,
  replayPoint,
  offRoute,
  drawing,
  onView,
}: AirportMapProps) {
  const { t, i18n } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | undefined>(undefined);
  const popupRef = useRef<maplibregl.Popup | undefined>(undefined);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onDeselectRef = useRef(onDeselect);
  onDeselectRef.current = onDeselect;
  const onDepartRef = useRef(onDepart);
  onDepartRef.current = onDepart;
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  // A route may be chosen before the map has loaded (the Fly section at start).
  const routeRef = useRef(route);
  routeRef.current = route;
  const drawingRef = useRef(drawing);
  drawingRef.current = drawing;
  const tRef = useRef(t);
  tRef.current = t;
  const { unit } = useLengthUnit();
  const unitRef = useRef(unit);
  unitRef.current = unit;
  const [baseMap, setBaseMapChoice] = useState<BaseMap>(() => loadBaseMap());
  // How many airports the map holds: the frame-rate check reports it.
  const airportCountRef = useRef(0);
  const initialBaseMap = useRef(baseMap);

  // Create the map once.
  useEffect(() => {
    if (container.current === null) return undefined;
    const map = new maplibregl.Map({
      container: container.current,
      style: baseStyle(initialBaseMap.current),
      center: MapView.initialCenter,
      zoom: MapView.initialZoom,
      maxZoom: MapView.maxZoom,
      attributionControl: { customAttribution: Attribution, compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // The language effect below writes the cluster counts for the current language.
    const tellView = () => {
      const bounds = map.getBounds();
      onViewRef.current?.({
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      });
    };
    map.on('moveend', tellView);
    map.once('idle', tellView);
    map.on('load', () => {
      addAirportLayers(map, i18next.language);
      addAreaLayers(map, LayerId.clusters);
      addLegMarkLayers(map);
      addRouteLayers(map);
      addFlightTrackLayers(map);
      addDrawLayers(map);
      setDrawnArea(map, drawingRef.current?.corners ?? []);
      // The panel and the fonts settle the map's size while it loads.
      map.resize();
      setRoute(map, routeRef.current, false);
    });
    // While an area is drawn, every click is a corner: airports are not picked.
    map.on('click', (event: MapMouseEvent) => {
      const current = drawingRef.current;
      if (current?.active === true) current.onAdd([event.lngLat.lng, event.lngLat.lat]);
    });
    map.on('click', LayerId.clusters, (event: MapLayerMouseEvent) => {
      if (drawingRef.current?.active === true) return;
      void zoomIntoCluster(map, event);
    });
    map.on('click', LayerId.airports, (event: MapLayerMouseEvent) => {
      if (drawingRef.current?.active === true) return;
      const ident = event.features?.[0]?.properties[AirportProperty.ident];
      if (typeof ident === 'string') onSelectRef.current(ident);
    });
    // A sight of an opened leg: its name, and on a saved tour "+ mandatory waypoint".
    map.on('click', LegMarkLayerId.sights, (event: MapLayerMouseEvent) => {
      if (drawingRef.current?.active === true) return;
      const feature = event.features?.[0];
      const id = String(feature?.properties.id);
      const sight = legSightOf(id);
      if (sight === undefined || feature?.geometry.type !== 'Point') return;
      popupRef.current?.remove();
      const popup = new maplibregl.Popup({ offset: MapView.selectedRadius }).setLngLat([
        sight.longitude,
        sight.latitude,
      ]);
      popup.setDOMContent(
        sightPopupElement(sight, sightWaypointsOf(id), tRef.current, () => popup.remove()),
      );
      popupRef.current = popup.addTo(map);
    });
    for (const layer of [LayerId.clusters, LayerId.airports, LegMarkLayerId.sights]) {
      const drawingCursor = () => (drawingRef.current?.active === true ? 'crosshair' : '');
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = drawingCursor() || 'pointer';
      });
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = drawingCursor()));
    }
    const stopHover = followHover(map, (airport) =>
      airportInfoElement(airport, tRef.current, AirportInfoDetail.brief, unitRef.current),
    );
    mapRef.current = map;
    // The panel beside the map can be dragged wider or narrower.
    const sized = new ResizeObserver(() => map.resize());
    sized.observe(container.current);
    return () => {
      sized.disconnect();
      stopHover();
      map.remove();
      mapRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    whenLoaded(mapRef.current, (map) => setBaseMap(map, baseMap));
    saveBaseMap(baseMap);
  }, [baseMap]);

  // A tour edited on the map is redrawn where the user is looking.
  const routeKeyRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const sameRoute = route?.key !== undefined && route.key === routeKeyRef.current;
    routeKeyRef.current = route?.key;
    whenLoaded(mapRef.current, (map) => setRoute(map, route, true, !sameRoute));
  }, [route]);

  useEffect(() => {
    whenLoaded(mapRef.current, (map) => setFlightTrack(map, flight));
  }, [flight]);

  useEffect(() => {
    whenLoaded(mapRef.current, (map) => setReplayPoint(map, replayPoint));
  }, [replayPoint]);

  useEffect(() => {
    whenLoaded(mapRef.current, (map) => setOffRoute(map, flight, offRoute ?? []));
  }, [flight, offRoute]);

  const corners = drawing?.corners;
  const drawingActive = drawing?.active === true;
  useEffect(() => {
    whenLoaded(mapRef.current, (map) => {
      setDrawnArea(map, corners ?? []);
      map.getCanvas().style.cursor = drawingActive ? 'crosshair' : '';
    });
  }, [corners, drawingActive]);

  // The countries or regions the route keeps to, outlined.
  const areaKey = (route?.areas ?? []).join(',');
  const [areaShown, setAreaShown] = useState(false);
  useEffect(() => {
    let live = true;
    const codes = areaKey === '' ? [] : areaKey.split(',');
    void Promise.all(codes.map(outlineOf)).then((found) => {
      if (!live) return;
      const shown = found.filter((outline) => outline !== undefined);
      setAreaShown(shown.length > 0);
      whenLoaded(mapRef.current, (map) => setAreas(map, shown));
    });
    return () => {
      live = false;
    };
  }, [areaKey]);

  // What the opened legs pass: sights, reporting points, airspaces.
  const legMarks = useLegMarks();
  useEffect(() => {
    whenLoaded(mapRef.current, (map) => setLegMarks(map, legMarks));
  }, [legMarks]);

  // The aircraft: a marker turned to its heading, removed when X-Plane goes away.
  const aircraftRef = useRef<maplibregl.Marker | undefined>(undefined);
  useEffect(() => {
    const map = mapRef.current;
    if (map === undefined) return;
    if (aircraft === undefined) {
      aircraftRef.current?.remove();
      aircraftRef.current = undefined;
      return;
    }
    aircraftRef.current ??= new maplibregl.Marker({
      element: aircraftElement(t(CommonKey.flyingAircraft)),
      rotationAlignment: 'map',
    })
      .setLngLat([aircraft.longitude, aircraft.latitude])
      .addTo(map);
    aircraftRef.current
      .setLngLat([aircraft.longitude, aircraft.latitude])
      .setRotation(aircraft.headingDegrees);
  }, [aircraft, t]);

  // Cluster counts are written the way the UI language writes numbers.
  useEffect(() => {
    whenLoaded(mapRef.current, (map) =>
      map.setLayoutProperty(LayerId.clusterCounts, 'text-field', clusterCountText(i18n.language)),
    );
  }, [i18n.language]);

  // Load the airports whenever the filters or the data change.
  useEffect(() => {
    const controller = new AbortController();
    void api
      .airportMap(filters, controller.signal)
      .then((points) =>
        whenLoaded(mapRef.current, (map) => {
          airportCountRef.current = points.length;
          setAirports(map, points);
        }),
      )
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
        const content = airportInfoElement(airport, t, AirportInfoDetail.full, unit);
        const popup = new maplibregl.Popup({ offset: MapView.selectedRadius })
          .setLngLat(at)
          .setDOMContent(content);
        // An open tour can be changed from here; the route redraws itself.
        const edit = routeRef.current?.edit;
        if (edit !== undefined) {
          const removable = edit.canRemove(airport.ident);
          content.append(
            editButton(t(removable ? CommonKey.mapRemoveFromTour : CommonKey.mapAddToTour), () => {
              popup.remove();
              onDeselectRef.current?.();
              if (removable) edit.remove(airport.ident);
              else edit.add(airport);
            }),
          );
        }
        if (edit === undefined && onDepartRef.current !== undefined) {
          content.append(
            editButton(t(CommonKey.mapDepartFromHere), () => {
              popup.remove();
              onDepartRef.current?.(airport.ident);
            }),
            editButton(t(CommonKey.mapHamburgerFromHere), () => {
              popup.remove();
              onDepartRef.current?.(airport.ident, true);
            }),
          );
        }
        popupRef.current = popup.addTo(loaded);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedIdent, t, unit]);

  return (
    <div className="map-frame">
      <div className="map" ref={container} aria-label={t(CommonKey.mapTitle)} />
      <MapLegend
        legMarks={legMarks}
        area={areaShown}
        grandTour={route?.context !== undefined}
        onCheckFrameRate={async () => {
          const map = mapRef.current;
          if (map === undefined) throw new Error('no map');
          return measureFrameRate(map, airportCountRef.current);
        }}
      />
      <select
        className="map-base-switch"
        value={baseMap}
        aria-label={t(CommonKey.mapBaseMap)}
        onChange={(event) => setBaseMapChoice(event.target.value as BaseMap)}
      >
        <option value={BaseMap.topographic}>{t(CommonKey.mapBaseTopographic)}</option>
        <option value={BaseMap.street}>{t(CommonKey.mapBaseStreet)}</option>
        <option value={BaseMap.simple}>{t(CommonKey.mapBaseSimple)}</option>
      </select>
    </div>
  );
}

function editButton(label: string, onClick: () => void): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'popup-action';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

/** A small aircraft seen from above, nose up; the marker turns it to the heading. */
function aircraftElement(label: string): HTMLElement {
  const element = document.createElement('div');
  element.className = 'aircraft-marker';
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.innerHTML =
    '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">' +
    '<path d="M16 2c1.2 0 2 1.3 2 3v7l11 6v3l-11-3v6l3 2.5V29l-5-1.5-5 1.5v-2.5l3-2.5v-6L3 21v-3l11-6V5c0-1.7.8-3 2-3z"/>' +
    '</svg>';
  return element;
}

/**
 * Shows a tooltip for the airport under the pointer. The map's rows carry no
 * names, so the details are asked for after a short rest of the pointer and
 * kept for the next time. Returns a function that stops following.
 */
function followHover(
  map: MapLibreMap,
  content: (airport: AirportDetail) => HTMLElement,
): () => void {
  const tooltip = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    className: 'airport-tooltip',
    offset: MapView.hoverOffsetPixels,
  });
  const known = new Map<string, AirportDetail>();
  let hovered: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = (airport: AirportDetail): void => {
    if (hovered !== airport.ident) return;
    tooltip
      .setLngLat([airport.longitude, airport.latitude])
      .setDOMContent(content(airport))
      .addTo(map);
  };
  const onMove = (event: MapLayerMouseEvent): void => {
    const ident = event.features?.[0]?.properties[AirportProperty.ident];
    if (typeof ident !== 'string' || ident === hovered) return;
    hovered = ident;
    clearTimeout(timer);
    const cached = known.get(ident);
    if (cached) {
      show(cached);
      return;
    }
    timer = setTimeout(() => {
      void api.airport(ident).then((airport) => {
        if (airport === undefined) return;
        known.set(ident, airport);
        show(airport);
      });
    }, MapView.hoverDelayMs);
  };
  const onLeave = (): void => {
    hovered = undefined;
    clearTimeout(timer);
    tooltip.remove();
  };
  map.on('mousemove', LayerId.airports, onMove);
  map.on('mouseleave', LayerId.airports, onLeave);
  return () => {
    onLeave();
    map.off('mousemove', LayerId.airports, onMove);
    map.off('mouseleave', LayerId.airports, onLeave);
  };
}

/** Outlines asked for while the page is open: a grand tour shows its area often. */
const outlines = new Map<string, Promise<AreaOutline | undefined>>();

function outlineOf(code: string): Promise<AreaOutline | undefined> {
  let found = outlines.get(code);
  if (found === undefined) {
    found = api.areaOutline(code).catch(() => {
      outlines.delete(code);
      return undefined;
    });
    outlines.set(code, found);
  }
  return found;
}

function setAirports(map: MapLibreMap, points: readonly AirportMapPoint[]): void {
  const source = map.getSource<GeoJSONSource>(SourceId.airports);
  source?.setData({
    type: 'FeatureCollection',
    features: points.map(([ident, longitude, latitude, kind, flags, runway]) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: {
        [AirportProperty.ident]: ident,
        [AirportProperty.kind]: kind,
        [AirportProperty.runway]: runway,
        [AirportProperty.closed]: (flags & AirportMapFlag.closed) !== 0,
        [AirportProperty.installed]: (flags & AirportMapFlag.installed) !== 0,
        [AirportProperty.toInstall]: (flags & AirportMapFlag.toInstall) !== 0,
      },
    })),
  });
}

function setSelected(map: MapLibreMap, at: [number, number] | undefined): void {
  map.getSource<GeoJSONSource>(SourceId.selected)?.setData({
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
