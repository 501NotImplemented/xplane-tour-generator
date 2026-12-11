/**
 * Route Replay (plan, section 10, Phase 10): plays a recorded flight back
 * on the map, at a chosen speed or by dragging along it, with the
 * aircraft's altitude, speeds and heading at each moment. Where the track
 * has no data the replay says so and keeps the last point recorded.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AltitudeProfile } from './AltitudeProfile';
import {
  CommonKey,
  replayAt,
  replayDuration,
  trackGaps,
  TrackPointField,
  type FlightRecord,
  type ReplayPoint,
} from '@xtour/core';

/** Seconds of flight per second of replay. */
const ReplaySpeed = {
  real: 1,
  fast: 10,
  faster: 30,
  minute: 60,
  fiveMinutes: 300,
} as const;
export const ReplaySpeeds: readonly number[] = Object.values(ReplaySpeed);
const DefaultSpeed = ReplaySpeed.faster;
const MsPerSecond = 1000;
const SecondsPerMinute = 60;
const SecondsPerHour = 3600;
const TwoDigits = 2;

/** "1:02:05" from seconds. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / SecondsPerHour);
  const minutes = Math.floor((whole % SecondsPerHour) / SecondsPerMinute);
  const rest = whole % SecondsPerMinute;
  const pad = (value: number) => String(value).padStart(TwoDigits, '0');
  return `${hours}:${pad(minutes)}:${pad(rest)}`;
}

export interface FlightReplayProps {
  readonly flight: FlightRecord;
  /** Where the aircraft is in the replay; undefined when it is not playing or shown. */
  readonly onPoint: (point: ReplayPoint | undefined) => void;
}

export function FlightReplay({ flight, onPoint }: FlightReplayProps) {
  const { t } = useTranslation();
  const start = flight.track[0]?.[TrackPointField.secondsSinceStart] ?? 0;
  const duration = replayDuration(flight.track);
  const gaps = useMemo(() => trackGaps(flight.track), [flight.track]);
  const [seconds, setSeconds] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(DefaultSpeed);
  const point = replayAt(flight.track, seconds);
  const pointRef = useRef(onPoint);
  pointRef.current = onPoint;

  // Another flight: from its start, stopped.
  useEffect(() => {
    setSeconds(start);
    setPlaying(false);
  }, [flight.id, start]);
  useEffect(() => pointRef.current(point), [point]);
  useEffect(() => () => pointRef.current(undefined), []);

  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = ((now - last) / MsPerSecond) * speed;
      last = now;
      setSeconds((current) => {
        const next = current + elapsed;
        if (next >= start + duration) {
          setPlaying(false);
          return start + duration;
        }
        return next;
      });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, start, duration]);

  if (point === undefined || duration <= 0) return null;
  const airspeed =
    point.indicatedAirspeedKnots === null
      ? ''
      : ` · ${t(CommonKey.flightsReplayIas, { speed: Math.round(point.indicatedAirspeedKnots) })}`;
  return (
    <div className="flight-replay">
      <div className="flight-replay-controls">
        <button
          type="button"
          onClick={() => {
            if (!playing && seconds >= start + duration) setSeconds(start);
            setPlaying(!playing);
          }}
        >
          {t(playing ? CommonKey.flightsReplayPause : CommonKey.flightsReplayPlay)}
        </button>
        <label>
          <span className="visually-hidden">{t(CommonKey.flightsReplaySpeed)}</span>
          <select
            value={speed}
            title={t(CommonKey.flightsReplaySpeed)}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {ReplaySpeeds.map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
        <input
          type="range"
          min={start}
          max={start + duration}
          step={1}
          value={seconds}
          aria-label={t(CommonKey.flightsReplayPosition)}
          onChange={(event) => setSeconds(Number(event.target.value))}
        />
        <span className="mono small">
          {clock(seconds - start)} / {clock(duration)}
        </span>
      </div>
      <AltitudeProfile
        track={flight.track}
        gaps={gaps}
        start={start}
        duration={duration}
        seconds={seconds}
        label={t(CommonKey.flightsReplayProfile)}
        onSeek={setSeconds}
      />
      <p className="mono small">
        {t(CommonKey.flightsReplayState, {
          altitude: Math.round(point.altitudeFeet),
          ground: Math.round(point.groundSpeedKnots),
          heading: Math.round(point.headingTrue),
        })}
        {airspeed}
        {point.onGround ? ` · ${t(CommonKey.flightsReplayOnGround)}` : ''}
      </p>
      {point.gap && <p className="warning-text small">{t(CommonKey.flightsReplayInGap)}</p>}
      {gaps.length > 0 && (
        <p className="muted small">
          {t(CommonKey.flightsReplayGaps, {
            gaps: gaps
              .map((gap) => `${clock(gap.fromSeconds - start)}–${clock(gap.toSeconds - start)}`)
              .join(', '),
          })}
        </p>
      )}
    </div>
  );
}
