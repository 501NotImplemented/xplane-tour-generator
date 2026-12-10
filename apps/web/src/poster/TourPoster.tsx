/**
 * A cover made from the route, in the style of the community tours' own
 * covers: night-blue ground, the country's flag and outline, the title set
 * large, four figures on plates, the route in gold. Drawn as SVG and turned
 * into a PNG to be saved as the tour's cover.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, FlightRules, type AreaOutline, type Tour } from '@xtour/core';
import { api } from '../api-client';
import { pathData, project, viewAround, type MapGeometry } from '../booklet/booklet-map';
import { loadBaseMap } from '../booklet/RouteMapSvg';
import { framedPoints, labelledStops, posterLine, posterTitle, roughDuration } from './tour-poster';

const Width = 1600;
const Height = 900;
const Map = { x: 720, y: 60, width: 840, height: 780 } as const;
const Gold = '#f2b84b';
const Font = "'Segoe UI', 'Inter', system-ui, sans-serif";
const MostLabels = 10;
const OutlineCountries = 2;
const Plate = { width: 150, height: 120, gap: 18, x: 70, y: 560 } as const;
const L = {
  left: 70,
  kickerAfterFlag: 170,
  titleGap: 30,
  restGap: 6,
  lineGap: 10,
  lineHeight: 38,
  labelBelow: 30,
  labelRoom: 120,
  bold: 700,
  medium: 500,
  plateValue: 62,
  plateLabel: 98,
  half: 2,
  corner: 50,
  bottom: 40,
} as const;
const LeadSize = { max: 130, min: 64, widthPerChar: 0.62, room: 620 } as const;

type Flags = Record<string, string>;
let flags: Promise<Flags> | undefined;
function loadFlags(): Promise<Flags> {
  flags ??= import('country-flag-icons/string/3x2').then((module) => module as unknown as Flags);
  return flags;
}

/** The country most of the tour's stops are in. */
function mainCountry(tour: Tour): string | undefined {
  const counts = new globalThis.Map<string, number>();
  for (const stop of tour.stops)
    if (stop.isoCountry !== null)
      counts.set(stop.isoCountry, (counts.get(stop.isoCountry) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function countries(tour: Tour): string[] {
  return [
    ...new Set(tour.stops.flatMap((stop) => (stop.isoCountry === null ? [] : [stop.isoCountry]))),
  ];
}

export function TourPoster({ tour, svgRef }: { tour: Tour; svgRef?: React.Ref<SVGSVGElement> }) {
  const { t } = useTranslation();
  const [outlines, setOutlines] = useState<AreaOutline[]>([]);
  const [lakes, setLakes] = useState<MapGeometry[]>([]);
  const [flag, setFlag] = useState<string>();
  const country = mainCountry(tour);

  useEffect(() => {
    let live = true;
    const codes = countries(tour);
    void (async () => {
      const shown =
        codes.length > OutlineCountries
          ? []
          : (
              await Promise.all(codes.map((code) => api.areaOutline(code).catch(() => undefined)))
            ).filter((outline): outline is AreaOutline => outline !== undefined);
      const base = await loadBaseMap().catch(() => undefined);
      const all =
        country === undefined ? undefined : (await loadFlags().catch(() => undefined))?.[country];
      if (!live) return;
      setOutlines(shown);
      setLakes(base?.lakes ?? []);
      setFlag(all);
    })();
    return () => {
      live = false;
    };
  }, [tour, country]);

  const view = useMemo(
    () => viewAround(framedPoints(tour.stops, outlines), Map.width, Map.height),
    [tour.stops, outlines],
  );
  const title = posterTitle(tour.name);
  const line = posterLine(tour.description, tour.name);
  const leadSize = Math.max(
    LeadSize.min,
    Math.min(LeadSize.max, LeadSize.room / (title.lead.length * LeadSize.widthPerChar)),
  );
  const at = (longitude: number, latitude: number) => project(view, longitude, latitude);
  const route = tour.stops.map((stop) => at(stop.longitude, stop.latitude).join(',')).join(' ');
  const loop = tour.stops.length > 1 && tour.stops[0]?.ident === tour.stops.at(-1)?.ident;
  const kicker =
    tour.rules.flightRules === FlightRules.ifr
      ? t(CommonKey.posterIfrTour)
      : t(CommonKey.posterVfrTour);
  const figures = [
    { value: String(tour.legs.length), label: t(CommonKey.posterLegs) },
    { value: Math.round(tour.totals.totalNm).toLocaleString('en'), label: 'NM' },
    {
      value: String(new Set(tour.stops.map((stop) => stop.ident)).size),
      label: t(CommonKey.posterAirports),
    },
    { value: roughDuration(tour.totals.flightMinutes), label: t(CommonKey.posterFlying) },
  ];
  const outlineGeometry = outlines.map((outline) => ({
    type: 'MultiPolygon',
    coordinates: outline.polygons,
  }));
  const titleTop = 250;
  const restSize = 64;
  const restTop = titleTop + L.titleGap + restSize;
  const lineTop = restTop + title.rest.length * (restSize + L.restGap) + L.lineGap;

  return (
    <svg
      ref={svgRef}
      className="tour-poster"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${Width} ${Height}`}
      role="img"
      aria-label={tour.name}
    >
      <defs>
        <radialGradient id="poster-ground" cx="0.7" cy="0.35" r="0.9">
          <stop offset="0" stopColor="#1d2a4a" />
          <stop offset="1" stopColor="#0b1120" />
        </radialGradient>
        <filter id="poster-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="poster-fade-gradient" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.7" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        {/* The country fades out towards the map's edges: no hard frame. */}
        <mask id="poster-fade" maskContentUnits="userSpaceOnUse">
          <rect width={Map.width} height={Map.height} fill="url(#poster-fade-gradient)" />
        </mask>
      </defs>
      <rect width={Width} height={Height} fill="url(#poster-ground)" />

      <g transform={`translate(${Map.x} ${Map.y})`}>
        <g mask="url(#poster-fade)">
          <path
            d={pathData(view, outlineGeometry)}
            fill="#1c2c50"
            stroke="#8fa6d6"
            strokeWidth="2"
          />
          <path d={pathData(view, lakes)} fill="#3b7dd8" opacity="0.8" />
        </g>
        <polyline
          points={route}
          fill="none"
          stroke={Gold}
          strokeWidth="4"
          strokeLinejoin="round"
          filter="url(#poster-glow)"
        />
        {tour.stops.map((stop, index) => {
          const [x, y] = at(stop.longitude, stop.latitude);
          return (
            <circle key={index} cx={x} cy={y} r="6" fill="#0b1120" stroke={Gold} strokeWidth="3" />
          );
        })}
        {labelledStops(tour.stops, MostLabels).map((stop, index) => {
          const [x, y] = at(stop.longitude, stop.latitude);
          const start = index === 0;
          return (
            <text
              key={stop.ident}
              x={x}
              y={y + L.labelBelow}
              textAnchor={
                x > Map.width - L.labelRoom ? 'end' : x < L.labelRoom ? 'start' : 'middle'
              }
              fill="#e8edf7"
              fontFamily={Font}
              fontSize="20"
              fontWeight={start ? L.bold : L.medium}
            >
              {start
                ? `${loop ? t(CommonKey.posterStartFinish) : t(CommonKey.posterStart)} ${stop.ident}`
                : stop.ident}
            </text>
          );
        })}
      </g>

      {flag !== undefined && (
        <image
          x="70"
          y="90"
          width="78"
          height="52"
          href={`data:image/svg+xml;base64,${btoa(flag)}`}
          preserveAspectRatio="none"
        />
      )}
      <text
        x={flag === undefined ? L.left : L.kickerAfterFlag}
        y="126"
        fill={Gold}
        fontFamily={Font}
        fontSize="26"
        fontWeight="700"
        letterSpacing="1"
      >
        {`${kicker} · X-PLANE 12`.toUpperCase()}
      </text>
      <text
        x="70"
        y={titleTop}
        fill="#ffffff"
        fontFamily={Font}
        fontSize={leadSize}
        fontWeight="800"
      >
        {title.lead.toUpperCase()}
      </text>
      {title.rest.map((text, index) => (
        <text
          key={index}
          x="70"
          y={restTop + index * (restSize + L.restGap)}
          fill={Gold}
          fontFamily={Font}
          fontSize={restSize}
          fontWeight="800"
        >
          {text.toUpperCase()}
        </text>
      ))}
      {line.map((text, index) => (
        <text
          key={index}
          x="70"
          y={lineTop + index * L.lineHeight}
          fill="#c9d3e6"
          fontFamily={Font}
          fontSize="28"
        >
          {text}
        </text>
      ))}
      {figures.map((figure, index) => {
        const x = Plate.x + index * (Plate.width + Plate.gap);
        return (
          <g key={figure.label}>
            <rect
              x={x}
              y={Plate.y}
              width={Plate.width}
              height={Plate.height}
              rx="12"
              fill="#16203a"
              stroke="#2a385c"
            />
            <text
              x={x + Plate.width / L.half}
              y={Plate.y + L.plateValue}
              textAnchor="middle"
              fill="#ffffff"
              fontFamily={Font}
              fontSize="44"
              fontWeight="700"
            >
              {figure.value}
            </text>
            <text
              x={x + Plate.width / L.half}
              y={Plate.y + L.plateLabel}
              textAnchor="middle"
              fill={Gold}
              fontFamily={Font}
              fontSize="18"
              fontWeight="700"
            >
              {figure.label.toUpperCase()}
            </text>
          </g>
        );
      })}
      <text x="70" y="800" fill="#8a97b3" fontFamily={Font} fontSize="22">
        {t(CommonKey.posterFooter, { count: tour.legs.length })}
      </text>
      <text
        x={Width - L.corner}
        y={Height - L.bottom}
        textAnchor="end"
        fill="#e8edf7"
        fontFamily={Font}
        fontSize="26"
        fontWeight="700"
      >
        X-Plane Tour Generator
      </text>
    </svg>
  );
}

const Jpeg = 0.9;

/** The poster as a JPEG file, ready to be saved as the cover. */
export async function posterFile(svg: SVGSVGElement, name: string): Promise<File> {
  const text = new XMLSerializer().serializeToString(svg);
  const image = new Image(Width, Height);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Width;
  canvas.height = Height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No canvas');
  context.drawImage(image, 0, 0, Width, Height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', Jpeg),
  );
  if (blob === null) throw new Error('No image');
  return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
}

/** The poster with a button that saves it as the cover. */
export function PosterMaker({
  tour,
  busy,
  onChoose,
}: {
  tour: Tour;
  busy: boolean;
  onChoose: (file: File) => Promise<void>;
}) {
  const { t } = useTranslation();
  const svg = useRef<SVGSVGElement>(null);
  return (
    <div className="wide poster-maker">
      <span>{t(CommonKey.posterHeading)}</span>
      <TourPoster tour={tour} svgRef={svg} />
      <p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            if (svg.current === null) return;
            await onChoose(await posterFile(svg.current, 'cover'));
          }}
        >
          {t(CommonKey.posterUse)}
        </button>{' '}
        <small className="muted">{t(CommonKey.posterHint)}</small>
      </p>
    </div>
  );
}
