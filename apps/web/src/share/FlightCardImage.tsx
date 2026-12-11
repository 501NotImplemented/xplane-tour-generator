/**
 * A recorded flight as a picture to share (plan, section 22, ideas from
 * AiROGUIDE, item 10): the route and the day set large, four figures, the
 * badges it earned, the track over the land in the colours of its height
 * and the altitude profile under it. Drawn as SVG, saved or copied as PNG.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  LandingStarRange,
  TrackPointField,
  type BadgeState,
  type FlightRecord,
  type FlightSummary,
} from '@xtour/core';
import { pathData, project, viewAround } from '../booklet/booklet-map';
import { loadBaseMap } from '../booklet/RouteMapSvg';
import { profileShape } from '../AltitudeProfile';
import { trackPieces } from '../map/flight-track-layers';
import { AltitudeRamp } from '../map/map.constants';
import { airTime, flightImageName, rampColor } from './flight-card';
import { svgImageFile } from './svg-image';

const Size = { width: 1600, height: 900 } as const;
const MapBox = { x: 720, y: 60, width: 840, height: 560 } as const;
const ProfileBox = { x: 720, y: 650, width: 840, height: 150 } as const;
const Plate = { width: 140, height: 120, gap: 16, x: 70, y: 470, value: 62, label: 98 } as const;
const Gold = '#f2b84b';
const Ink = '#e8edf7';
const Muted = '#8a97b3';
const Font = "'Segoe UI', 'Inter', system-ui, sans-serif";
const Bold = 700;
const MostBadges = 4;
const BadgeLine = { y: 715, gap: 40 } as const;
const FilledStar = '★';
const EmptyStar = '☆';
const DateLength = 10;
const Corner = 50;
const Half = 2;
const ProfileCaptionY = 836;
const BrandY = 860;

interface Layers {
  readonly land: string;
  readonly lakes: string;
  readonly borders: string;
}

export function FlightCardImage({
  flight,
  summary,
  badges,
  svgRef,
}: {
  readonly flight: FlightRecord;
  readonly summary: FlightSummary;
  readonly badges: readonly BadgeState[];
  readonly svgRef?: React.Ref<SVGSVGElement>;
}) {
  const { t } = useTranslation();
  const view = useMemo(() => {
    const points = flight.track.map((point) => ({
      latitude: point[TrackPointField.latitude],
      longitude: point[TrackPointField.longitude],
    }));
    return points.length === 0 ? undefined : viewAround(points, MapBox.width, MapBox.height);
  }, [flight.track]);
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
  const pieces = useMemo(() => trackPieces(flight.track), [flight.track]);
  const profile = useMemo(() => profileShape(flight.track), [flight.track]);

  const from = summary.departure ?? '—';
  const to = summary.arrival ?? '—';
  const stars = summary.landingStars ?? null;
  const plates = [
    { value: String(Math.round(flight.distanceNm)), label: t(CommonKey.shareDistance) },
    { value: airTime(flight.airborneSeconds), label: t(CommonKey.shareAirTime) },
    { value: String(Math.round(flight.maxAltitudeFeet)), label: t(CommonKey.shareHighest) },
    ...(stars === null
      ? []
      : [
          {
            value: `${stars}/${LandingStarRange.max}`,
            label: t(CommonKey.shareLanding),
          },
        ]),
  ];
  const names = badges.slice(0, MostBadges).map((badge) => {
    const name = t(`badges.${badge.id}.name`);
    return badge.levels > 1 ? t(CommonKey.badgesLevelLine, { name, level: badge.level }) : name;
  });

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${Size.width} ${Size.height}`}
      className="flight-card-image"
      role="img"
      aria-label={`${from} → ${to}`}
    >
      <defs>
        <linearGradient id="flight-card-ramp" x1="0" y1="1" x2="0" y2="0">
          {AltitudeRamp.map((stop) => (
            <stop key={stop.level} offset={stop.level} stopColor={stop.color} />
          ))}
        </linearGradient>
        <clipPath id="flight-card-map">
          <rect x="0" y="0" width={MapBox.width} height={MapBox.height} rx="18" />
        </clipPath>
      </defs>
      <rect width={Size.width} height={Size.height} fill="#0e1a2b" />
      <text x="70" y="110" fill={Gold} fontFamily={Font} fontSize="30" fontWeight={Bold}>
        {t(CommonKey.shareKicker, { date: flight.startedAt.slice(0, DateLength) })}
      </text>
      <text x="70" y="250" fill={Ink} fontFamily={Font} fontSize="120" fontWeight={Bold}>
        {from}
      </text>
      <text x="70" y="380" fill={Ink} fontFamily={Font} fontSize="120" fontWeight={Bold}>
        <tspan fill={Gold}>→ </tspan>
        {to}
      </text>
      <text x="70" y="430" fill={Muted} fontFamily={Font} fontSize="30">
        {summary.aircraft ?? t(CommonKey.flightsUnknownAircraft)}
      </text>
      {plates.map((plate, index) => (
        <g
          key={plate.label}
          transform={`translate(${Plate.x + index * (Plate.width + Plate.gap)} ${Plate.y})`}
        >
          <rect width={Plate.width} height={Plate.height} rx="14" fill="#16263d" />
          <text
            x={Plate.width / Half}
            y={Plate.value}
            textAnchor="middle"
            fill={Ink}
            fontFamily={Font}
            fontSize="40"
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
      {stars !== null && (
        <text x="70" y="650" fill={Gold} fontFamily={Font} fontSize="34">
          {FilledStar.repeat(stars)}
          {EmptyStar.repeat(LandingStarRange.max - stars)}
        </text>
      )}
      {names.map((name, index) => (
        <text
          key={name}
          x="70"
          y={BadgeLine.y + index * BadgeLine.gap}
          fill={Ink}
          fontFamily={Font}
          fontSize="26"
        >
          <tspan fill={Gold}>● </tspan>
          {name}
        </text>
      ))}
      <g transform={`translate(${MapBox.x} ${MapBox.y})`}>
        <g clipPath="url(#flight-card-map)">
          <rect width={MapBox.width} height={MapBox.height} fill="#13304f" />
          {layers !== undefined && (
            <>
              <path d={layers.land} fill="#22364f" />
              <path d={layers.lakes} fill="#13304f" />
              <path d={layers.borders} fill="none" stroke="#3b5578" strokeWidth="1.5" />
            </>
          )}
          {view !== undefined &&
            pieces.map((piece, index) => (
              <polyline
                key={index}
                points={piece.geometry.coordinates
                  .map(([longitude = 0, latitude = 0]) =>
                    project(view, longitude, latitude).join(','),
                  )
                  .join(' ')}
                fill="none"
                stroke={rampColor(piece.properties.level)}
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
        </g>
      </g>
      {profile !== undefined && (
        <svg
          x={ProfileBox.x}
          y={ProfileBox.y}
          width={ProfileBox.width}
          height={ProfileBox.height}
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
        >
          <rect width="1000" height="100" fill="#16263d" />
          <path d={profile.path} fill="url(#flight-card-ramp)" />
        </svg>
      )}
      {profile !== undefined && (
        <text x={ProfileBox.x} y={ProfileCaptionY} fill={Muted} fontFamily={Font} fontSize="20">
          {t(CommonKey.shareProfile, {
            low: Math.round(profile.lowestFeet),
            high: Math.round(profile.highestFeet),
          })}
        </text>
      )}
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

/** The card with buttons to save it or copy it. */
export function FlightShare(props: {
  readonly flight: FlightRecord;
  readonly summary: FlightSummary;
  readonly badges: readonly BadgeState[];
}) {
  const { t } = useTranslation();
  const svg = useRef<SVGSVGElement>(null);
  const [note, setNote] = useState<string>();
  const image = async () => {
    if (svg.current === null) throw new Error('No card');
    const { flight } = props;
    return svgImageFile(
      svg.current,
      Size,
      flightImageName(props.summary.departure, props.summary.arrival, flight.startedAt),
      'image/png',
    );
  };
  return (
    <details className="flight-share">
      <summary>{t(CommonKey.shareTitle)}</summary>
      <FlightCardImage {...props} svgRef={svg} />
      <p>
        <button
          type="button"
          onClick={async () => {
            const file = await image();
            const url = URL.createObjectURL(file);
            const link = document.createElement('a');
            link.href = url;
            link.download = file.name;
            link.click();
            URL.revokeObjectURL(url);
          }}
        >
          {t(CommonKey.shareSave)}
        </button>{' '}
        <button
          type="button"
          onClick={async () => {
            try {
              const file = await image();
              await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
              setNote(t(CommonKey.shareCopied));
            } catch {
              setNote(t(CommonKey.shareCopyFailed));
            }
          }}
        >
          {t(CommonKey.shareCopy)}
        </button>{' '}
        {note !== undefined && <small className="muted">{note}</small>}
      </p>
    </details>
  );
}
