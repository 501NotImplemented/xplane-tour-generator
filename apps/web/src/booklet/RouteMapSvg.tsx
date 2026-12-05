/**
 * The route drawn over the Natural Earth layers, for the booklet's printed
 * pages: numbered legs, the airports and their codes.
 */
import { useEffect, useMemo, useState } from 'react';
import { BaseMapUrl } from '../map/map.constants';
import { pathData, project, viewAround, type MapGeometry, type MapPoint } from './booklet-map';

interface Layers {
  readonly land: string;
  readonly lakes: string;
  readonly borders: string;
}

interface FeatureCollection {
  readonly features: readonly { readonly geometry: MapGeometry | null }[];
}

async function geometries(url: string): Promise<MapGeometry[]> {
  const collection = (await (await fetch(url)).json()) as FeatureCollection;
  return collection.features.flatMap((feature) =>
    feature.geometry === null ? [] : [feature.geometry],
  );
}

let baseMap: Promise<Record<keyof Layers, MapGeometry[]>> | undefined;
function loadBaseMap(): Promise<Record<keyof Layers, MapGeometry[]>> {
  baseMap ??= Promise.all([
    geometries(BaseMapUrl.land),
    geometries(BaseMapUrl.lakes),
    geometries(BaseMapUrl.borders),
  ]).then(([land, lakes, borders]) => ({ land, lakes, borders }));
  return baseMap;
}

export interface MapStop extends MapPoint {
  readonly ident: string;
}

const Width = 1000;
const Height = 620;
const StopRadius = 7;
const NumberRadius = 12;
const LabelOffset = 11;
const Half = 2;

export function RouteMapSvg({
  stops,
  legs,
  onReady,
}: {
  stops: readonly MapStop[];
  legs: readonly { readonly from: string; readonly to: string }[];
  /** Called once the base map is drawn (or could not be loaded). */
  onReady?: () => void;
}) {
  const [layers, setLayers] = useState<Layers>();
  const view = useMemo(() => viewAround(stops, Width, Height), [stops]);

  useEffect(() => {
    let live = true;
    loadBaseMap().then(
      (map) => {
        if (!live) return;
        setLayers({
          land: pathData(view, map.land),
          lakes: pathData(view, map.lakes),
          borders: pathData(view, map.borders),
        });
      },
      () => live && setLayers({ land: '', lakes: '', borders: '' }),
    );
    return () => {
      live = false;
    };
  }, [view]);

  useEffect(() => {
    if (layers !== undefined) onReady?.();
  }, [layers, onReady]);

  const at = (ident: string): [number, number] | undefined => {
    const stop = stops.find((candidate) => candidate.ident === ident);
    return stop === undefined ? undefined : project(view, stop.longitude, stop.latitude);
  };
  const unique = stops.filter(
    (stop, index) => stops.findIndex((other) => other.ident === stop.ident) === index,
  );
  const ends = legs.flatMap((leg) => {
    const from = at(leg.from);
    const to = at(leg.to);
    return from === undefined || to === undefined ? [] : [{ from, to }];
  });

  return (
    <svg className="route-map" viewBox={`0 0 ${Width} ${Height}`} role="img">
      <rect className="sea" width={Width} height={Height} />
      {layers !== undefined && (
        <>
          <path className="land" d={layers.land} />
          <path className="lakes" d={layers.lakes} />
          <path className="borders" d={layers.borders} />
        </>
      )}
      {ends.map(({ from, to }, index) => (
        <line key={index} className="leg" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
      ))}
      {unique.map((stop) => {
        const [x, y] = project(view, stop.longitude, stop.latitude);
        return (
          <g key={stop.ident}>
            <circle className="stop" cx={x} cy={y} r={StopRadius} />
            <text className="stop-label" x={x + LabelOffset} y={y - LabelOffset}>
              {stop.ident}
            </text>
          </g>
        );
      })}
      {ends.map(({ from, to }, index) => {
        const x = (from[0] + to[0]) / Half;
        const y = (from[1] + to[1]) / Half;
        return (
          <g key={index}>
            <circle className="leg-number" cx={x} cy={y} r={NumberRadius} />
            <text className="leg-number-text" x={x} y={y}>
              {index + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
