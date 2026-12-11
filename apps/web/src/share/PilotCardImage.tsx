/**
 * The pilot's statistics and passport as a picture to share (plan,
 * section 22, ideas from AiROGUIDE, item 10): hours set large, six
 * figures, the longest flight and the continents, the routes flown over
 * the land, and the passport's stamps. Drawn as SVG, saved or copied as PNG.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type PilotStatisticsResponse } from '@xtour/core';
import { pathData, project, viewAround } from '../booklet/booklet-map';
import { loadBaseMap } from '../booklet/RouteMapSvg';
import { badgeHue } from '../airline-view';
import { continentTally } from '../passport-view';
import { ContinentKeys } from '../TourFilters';
import { cardStamps } from './flight-card';
import { ShareButtons } from './ShareButtons';
import { svgImageFile } from './svg-image';

const Size = { width: 1600, height: 900 } as const;
const MapBox = { x: 720, y: 60, width: 840, height: 480 } as const;
const Stamp = { x: 760, y: 665, radius: 38, gap: 100, perRow: 8, rows: 2, rowGap: 96 } as const;
const Plate = {
  width: 190,
  height: 100,
  gap: 16,
  x: 70,
  y: 400,
  value: 54,
  label: 84,
  perRow: 3,
} as const;
const Continent = { y: 715, gap: 36, barX: 360, barWidth: 260, barHeight: 12, most: 4 } as const;
const Gold = '#f2b84b';
const Ink = '#e8edf7';
const Muted = '#8a97b3';
const Font = "'Segoe UI', 'Inter', system-ui, sans-serif";
const Bold = 700;
const Half = 2;
const BrandY = 860;
const Corner = 50;
const StampLabelY = 596;
const DateLength = 10;

interface Layers {
  readonly land: string;
  readonly lakes: string;
  readonly borders: string;
}

export function PilotCardImage({
  statistics,
  svgRef,
}: {
  readonly statistics: PilotStatisticsResponse;
  readonly svgRef?: React.Ref<SVGSVGElement>;
}) {
  const { t, i18n } = useTranslation();
  const number = (value: number) => value.toLocaleString(i18n.language);
  const view = useMemo(
    () =>
      statistics.places.length === 0
        ? undefined
        : viewAround(statistics.places, MapBox.width, MapBox.height),
    [statistics.places],
  );
  const [layers, setLayers] = useState<Layers>();
  useEffect(() => {
    if (view === undefined) return undefined;
    let live = true;
    loadBaseMap().then(
      (map) =>
        live &&
        setLayers({
          land: pathData(view, map.land),
          lakes: pathData(view, map.lakes),
          borders: pathData(view, map.borders),
        }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [view]);
  const places = useMemo(
    () => new Map(statistics.places.map((place) => [place.ident, place])),
    [statistics.places],
  );
  const plates = [
    { value: number(statistics.flights), label: t(CommonKey.statisticsFlights) },
    { value: number(statistics.landings), label: t(CommonKey.statisticsLandings) },
    { value: number(statistics.distanceNm), label: `${t(CommonKey.statisticsDistance)}, NM` },
    { value: number(statistics.airports), label: t(CommonKey.statisticsAirports) },
    { value: number(statistics.countries.length), label: t(CommonKey.statisticsCountries) },
    { value: number(statistics.regions), label: t(CommonKey.statisticsRegions) },
  ];
  const stamps = cardStamps(statistics.passport, Stamp.perRow * Stamp.rows);
  const continents = continentTally(statistics.passport).slice(0, Continent.most);

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${Size.width} ${Size.height}`}
      className="flight-card-image"
      role="img"
      aria-label={t(CommonKey.statisticsTitle)}
    >
      <defs>
        <clipPath id="pilot-card-map">
          <rect x="0" y="0" width={MapBox.width} height={MapBox.height} rx="18" />
        </clipPath>
      </defs>
      <rect width={Size.width} height={Size.height} fill="#0e1a2b" />
      <text x="70" y="110" fill={Gold} fontFamily={Font} fontSize="30" fontWeight={Bold}>
        {statistics.since === null
          ? t(CommonKey.sharePilot)
          : t(CommonKey.sharePilotSince, { date: statistics.since.slice(0, DateLength) })}
      </text>
      <text x="70" y="250" fill={Ink} fontFamily={Font} fontSize="140" fontWeight={Bold}>
        {number(statistics.hours)}
      </text>
      <text x="70" y="310" fill={Muted} fontFamily={Font} fontSize="34">
        {t(CommonKey.shareHours)}
      </text>
      {plates.map((plate, index) => (
        <g
          key={plate.label}
          transform={`translate(${Plate.x + (index % Plate.perRow) * (Plate.width + Plate.gap)} ${
            Plate.y + Math.floor(index / Plate.perRow) * (Plate.height + Plate.gap)
          })`}
        >
          <rect width={Plate.width} height={Plate.height} rx="14" fill="#16263d" />
          <text
            x={Plate.width / Half}
            y={Plate.value}
            textAnchor="middle"
            fill={Ink}
            fontFamily={Font}
            fontSize="36"
            fontWeight={Bold}
          >
            {plate.value}
          </text>
          <text
            x={Plate.width / Half}
            y={Plate.label}
            textAnchor="middle"
            fill={Muted}
            fontFamily={Font}
            fontSize="20"
          >
            {plate.label}
          </text>
        </g>
      ))}
      {statistics.longest !== null && (
        <text x="70" y="668" fill={Ink} fontFamily={Font} fontSize="24">
          {t(CommonKey.shareLongest, {
            from: statistics.longest.from,
            to: statistics.longest.to,
            distance: number(statistics.longest.distanceNm),
          })}
        </text>
      )}
      {continents.map((tally, index) => {
        const y = Continent.y + index * Continent.gap;
        return (
          <g key={tally.continent}>
            <text x="70" y={y} fill={Muted} fontFamily={Font} fontSize="22">
              {t(ContinentKeys[tally.continent])} · {tally.stamped}/{tally.total}
            </text>
            <rect
              x={Continent.barX}
              y={y - Continent.barHeight}
              width={Continent.barWidth}
              height={Continent.barHeight}
              rx="6"
              fill="#16263d"
            />
            <rect
              x={Continent.barX}
              y={y - Continent.barHeight}
              width={(Continent.barWidth * tally.stamped) / Math.max(1, tally.total)}
              height={Continent.barHeight}
              rx="6"
              fill={Gold}
            />
          </g>
        );
      })}
      <g transform={`translate(${MapBox.x} ${MapBox.y})`}>
        <g clipPath="url(#pilot-card-map)">
          <rect width={MapBox.width} height={MapBox.height} fill="#13304f" />
          {layers !== undefined && (
            <>
              <path d={layers.land} fill="#22364f" />
              <path d={layers.lakes} fill="#13304f" />
              <path d={layers.borders} fill="none" stroke="#3b5578" strokeWidth="1.5" />
            </>
          )}
          {view !== undefined &&
            statistics.routes.map(([a, b]) => {
              const from = places.get(a);
              const to = places.get(b);
              if (from === undefined || to === undefined) return null;
              const [x1, y1] = project(view, from.longitude, from.latitude);
              const [x2, y2] = project(view, to.longitude, to.latitude);
              return (
                <line
                  key={`${a}-${b}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={Gold}
                  strokeOpacity="0.7"
                  strokeWidth="2.5"
                />
              );
            })}
          {view !== undefined &&
            statistics.places.map((place) => {
              const [x, y] = project(view, place.longitude, place.latitude);
              return <circle key={place.ident} cx={x} cy={y} r="4" fill={Ink} />;
            })}
        </g>
      </g>
      {stamps.shown.length > 0 && (
        <text
          x={MapBox.x}
          y={StampLabelY}
          fill={Gold}
          fontFamily={Font}
          fontSize="24"
          fontWeight={Bold}
        >
          {t(CommonKey.statisticsPassport)}
        </text>
      )}
      {[
        ...stamps.shown.map((stamp) => stamp.country),
        ...(stamps.more > 0 ? [`+${stamps.more}`] : []),
      ].map((code, index) => {
        const cx = Stamp.x + (index % Stamp.perRow) * Stamp.gap;
        const cy = Stamp.y + Math.floor(index / Stamp.perRow) * Stamp.rowGap;
        const color = code.startsWith('+') ? Muted : `hsl(${badgeHue(code)} 60% 62%)`;
        return (
          <g key={code}>
            <circle
              cx={cx}
              cy={cy}
              r={Stamp.radius}
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeDasharray="7 5"
            />
            <text
              x={cx}
              y={cy + Stamp.radius / Half / Half}
              textAnchor="middle"
              fill={color}
              fontFamily={Font}
              fontSize="28"
              fontWeight={Bold}
            >
              {code}
            </text>
          </g>
        );
      })}
      <text
        x={Size.width - Corner}
        y={BrandY}
        textAnchor="end"
        fill={Ink}
        fontFamily={Font}
        fontSize="26"
        fontWeight={Bold}
      >
        X-Plane Tour Generator
      </text>
    </svg>
  );
}

/** The pilot card with buttons to save it or copy it. */
export function PilotShare({ statistics }: { readonly statistics: PilotStatisticsResponse }) {
  const { t } = useTranslation();
  const svg = useRef<SVGSVGElement>(null);
  const image = async () => {
    if (svg.current === null) throw new Error('No card');
    const day = new Date().toISOString().slice(0, DateLength);
    return svgImageFile(svg.current, Size, `pilot-${day}`, 'image/png');
  };
  return (
    <details className="flight-share">
      <summary>{t(CommonKey.sharePilotTitle)}</summary>
      <PilotCardImage statistics={statistics} svgRef={svg} />
      <ShareButtons image={image} />
    </details>
  );
}
