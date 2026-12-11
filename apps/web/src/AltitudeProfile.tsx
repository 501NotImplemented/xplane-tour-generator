/**
 * The replay's altitude profile (plan, section 22, ideas from AiROGUIDE,
 * item 7): the flight's altitude over time, filled with the colours of the
 * track on the map, the replay's moment as a line, and the track's gaps
 * shaded. A click or a drag moves the replay there.
 */
import { useMemo, type PointerEvent } from 'react';
import { TrackPointField, type TrackGap, type TrackPoint } from '@xtour/core';
import { AltitudeRamp } from './map/map.constants';
import { ProfileSize } from './altitude-profile.constants';

export interface ProfileShape {
  /** The outline from the first to the last moment, in the chart's units. */
  readonly path: string;
  readonly lowestFeet: number;
  readonly highestFeet: number;
}

/** The profile's outline, thinned to at most `ProfileSize.maxPoints` points. */
export function profileShape(track: readonly TrackPoint[]): ProfileShape | undefined {
  const first = track[0];
  const last = track.at(-1);
  if (first === undefined || last === undefined || track.length < ProfileSize.minPoints) {
    return undefined;
  }
  const at = (point: TrackPoint) => point[TrackPointField.secondsSinceStart];
  const altitude = (point: TrackPoint) => point[TrackPointField.altitudeFeet];
  const start = at(first);
  const duration = at(last) - start;
  if (duration <= 0) return undefined;
  let lowest = Infinity;
  let highest = -Infinity;
  for (const point of track) {
    lowest = Math.min(lowest, altitude(point));
    highest = Math.max(highest, altitude(point));
  }
  const span = Math.max(highest - lowest, ProfileSize.minSpanFeet);
  const step = Math.max(1, Math.ceil(track.length / ProfileSize.maxPoints));
  const x = (point: TrackPoint) => ((at(point) - start) / duration) * ProfileSize.width;
  const y = (point: TrackPoint) =>
    ProfileSize.height - ((altitude(point) - lowest) / span) * ProfileSize.height;
  const round = (value: number) =>
    Math.round(value * ProfileSize.precision) / ProfileSize.precision;
  let path = `M0 ${ProfileSize.height}`;
  for (let index = 0; index < track.length; index += step) {
    const point = track[index] as TrackPoint;
    path += `L${round(x(point))} ${round(y(point))}`;
  }
  path += `L${ProfileSize.width} ${round(y(last))}L${ProfileSize.width} ${ProfileSize.height}Z`;
  return { path, lowestFeet: lowest, highestFeet: highest };
}

export interface AltitudeProfileProps {
  readonly track: readonly TrackPoint[];
  readonly gaps: readonly TrackGap[];
  readonly start: number;
  readonly duration: number;
  readonly seconds: number;
  readonly label: string;
  readonly onSeek: (seconds: number) => void;
}

export function AltitudeProfile(props: AltitudeProfileProps) {
  const { track, gaps, start, duration, seconds, label, onSeek } = props;
  const shape = useMemo(() => profileShape(track), [track]);
  if (shape === undefined || duration <= 0) return null;
  const toX = (moment: number) => ((moment - start) / duration) * ProfileSize.width;
  const seek = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    onSeek(start + fraction * duration);
  };
  return (
    <figure className="altitude-profile">
      <svg
        viewBox={`0 0 ${ProfileSize.width} ${ProfileSize.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seek(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons !== 0) seek(event);
        }}
      >
        <title>{label}</title>
        <defs>
          <linearGradient id="altitude-ramp" x1="0" y1="1" x2="0" y2="0">
            {AltitudeRamp.map((stop) => (
              <stop key={stop.level} offset={stop.level} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
        {gaps.map((gap) => (
          <rect
            key={gap.fromSeconds}
            className="altitude-profile-gap"
            x={toX(gap.fromSeconds)}
            y={0}
            width={Math.max(1, toX(gap.toSeconds) - toX(gap.fromSeconds))}
            height={ProfileSize.height}
          />
        ))}
        <path d={shape.path} fill="url(#altitude-ramp)" />
        <line
          className="altitude-profile-now"
          x1={toX(seconds)}
          x2={toX(seconds)}
          y1={0}
          y2={ProfileSize.height}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="muted small mono">
        <span>{Math.round(shape.highestFeet)} ft</span>
        <span>{Math.round(shape.lowestFeet)} ft</span>
      </figcaption>
    </figure>
  );
}
