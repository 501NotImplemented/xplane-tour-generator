/**
 * The route drawn over the Natural Earth layers, for the booklet's printed
 * pages: numbered legs, the airports and their codes; with `marks`, each
 * leg's sights (green triangles) and VFR reporting points (blue dots,
 * filled when compulsory).
 */
import { useEffect, useMemo, useState } from 'react';
import { BaseMapUrl } from '../map/map.constants';
import {
  mapMarks,
  MaxNamedSights,
  pathData,
  project,
  viewAround,
  type MapGeometry,
  type MapMark,
  type MapPoint,
} from './booklet-map';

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
export function loadBaseMap(): Promise<Record<keyof Layers, MapGeometry[]>> {
  baseMap ??= Promise.all([
    geometries(BaseMapUrl.land),
    geometries(BaseMapUrl.lakes),
    geometries(BaseMapUrl.borders),
  ]).then(([land, lakes, borders]) => ({ land, lakes, borders }));
  return baseMap;
}

export interface MapStop extends MapPoint {
  readonly ident: string;
  /** A class name for the stop's dot: a grand tour's target status. */
  readonly status?: string;
}

const Width = 1000;
const Height = 620;
const StopRadius = 7;
/** Many airports (a grand tour): small dots, no codes. */
const CompactStopRadius = 3.5;
const NumberRadius = 12;
const LabelOffset = 11;
const Half = 2;
const SightSize = 6;
const PointRadius = 4;
const MarkLabelOffset = 8;
/** Long Wikidata names are cut on the map; the leg card has them whole. */
const MaxMarkLabel = 24;

export function RouteMapSvg({
  stops,
  legs,
  onReady,
  compact = false,
  legNumbers,
  marks,
}: {
  stops: readonly MapStop[];
  /** `done`: an airline route flown (solid); false: not yet (dashed); absent: a leg. */
  legs: readonly { readonly from: string; readonly to: string; readonly done?: boolean }[];
  /** Small dots without codes, for a map of many airports. */
  compact?: boolean;
  /** The number shown on each leg (null: none); absent: legs numbered 1, 2, 3… */
  legNumbers?: readonly (number | null)[];
  /** Called once the base map is drawn (or could not be loaded). */
  onReady?: () => void;
  /** Per leg, in order: its sights and reporting points (null or undefined: none). */
  marks?: {
    readonly sights: readonly (readonly MapMark[] | null | undefined)[];
    readonly points: readonly (readonly MapMark[] | null | undefined)[];
  };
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
  const shown = marks === undefined ? [] : mapMarks(view, marks.sights, marks.points);
  const nameSights = shown.filter((mark) => mark.kind === 'sight').length <= MaxNamedSights;
  const ends = legs.flatMap((leg, index) => {
    const from = at(leg.from);
    const to = at(leg.to);
    return from === undefined || to === undefined ? [] : [{ from, to, index, done: leg.done }];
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
      {ends.map(({ from, to, index, done }) => (
        <line
          key={index}
          className={['leg', compact ? 'thin' : '', done === false ? 'todo' : '']
            .filter(Boolean)
            .join(' ')}
          x1={from[0]}
          y1={from[1]}
          x2={to[0]}
          y2={to[1]}
        />
      ))}
      {shown.map((mark, index) => {
        const [x, y] = project(view, mark.longitude, mark.latitude);
        return mark.kind === 'sight' ? (
          <g key={`s${index}`}>
            <polygon
              className="sight-mark"
              points={`${x},${y - SightSize} ${x + SightSize},${y + SightSize} ${x - SightSize},${y + SightSize}`}
            >
              <title>{mark.name}</title>
            </polygon>
            {nameSights && (
              <text className="mark-label" x={x + MarkLabelOffset} y={y + SightSize / Half}>
                {mark.name.length > MaxMarkLabel
                  ? `${mark.name.slice(0, MaxMarkLabel - 1)}…`
                  : mark.name}
              </text>
            )}
          </g>
        ) : (
          <circle
            key={`p${index}`}
            className={mark.compulsory === true ? 'point-mark compulsory' : 'point-mark'}
            cx={x}
            cy={y}
            r={PointRadius}
          >
            <title>{mark.name}</title>
          </circle>
        );
      })}
      {unique.map((stop) => {
        const [x, y] = project(view, stop.longitude, stop.latitude);
        return (
          <g key={stop.ident}>
            <circle
              className={stop.status === undefined ? 'stop' : `stop ${stop.status}`}
              cx={x}
              cy={y}
              r={compact ? CompactStopRadius : StopRadius}
            />
            {!compact && (
              <text className="stop-label" x={x + LabelOffset} y={y - LabelOffset}>
                {stop.ident}
              </text>
            )}
          </g>
        );
      })}
      {ends.map(({ from, to, index }) => {
        const label = legNumbers === undefined ? index + 1 : legNumbers[index];
        if (label === null || label === undefined) return null;
        const x = (from[0] + to[0]) / Half;
        const y = (from[1] + to[1]) / Half;
        return (
          <g key={index}>
            <circle className="leg-number" cx={x} cy={y} r={NumberRadius} />
            <text className="leg-number-text" x={x} y={y}>
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
