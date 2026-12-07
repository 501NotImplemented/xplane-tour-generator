/**
 * The map's frame-rate check (M2: 50 frames a second while panning and
 * zooming with every airport on the map). The map moves along a fixed path
 * over the airports' densest parts, at the zooms where clusters split and
 * idents appear, while every frame's time is taken; run it in the
 * application's own window, with nothing else busy.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';
import { FrameRateCheck, FrameRatePath } from './map.constants';

export { FrameRateCheck, FrameRatePath };

export interface FrameRateResult {
  readonly frames: number;
  /** Frames a second over the whole run. */
  readonly averageFps: number;
  /** Frames a second of the slow frames (FrameRateCheck.slowShare). */
  readonly slowFps: number;
  readonly airports: number;
  /** The average and the slow frames both reach the target. */
  readonly passed: boolean;
}

const MsPerSecond = 1000;

export function frameRateResult(intervalsMs: readonly number[], airports: number): FrameRateResult {
  const total = intervalsMs.reduce((sum, interval) => sum + interval, 0);
  if (intervalsMs.length === 0 || total <= 0) {
    return { frames: 0, averageFps: 0, slowFps: 0, airports, passed: false };
  }
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const slowIndex = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * FrameRateCheck.slowShare) - 1,
  );
  const averageFps = (MsPerSecond * intervalsMs.length) / total;
  const slowFps = MsPerSecond / (sorted[slowIndex] ?? total);
  return {
    frames: intervalsMs.length,
    averageFps: Math.round(averageFps),
    slowFps: Math.round(slowFps),
    airports,
    passed: averageFps >= FrameRateCheck.targetFps && slowFps >= FrameRateCheck.targetFps,
  };
}

/** Moves the map along FrameRatePath and times every frame drawn on the way. */
export async function measureFrameRate(
  map: MapLibreMap,
  airports: number,
): Promise<FrameRateResult> {
  const intervals: number[] = [];
  let last: number | undefined;
  let running = true;
  const tick = (now: number) => {
    if (last !== undefined) intervals.push(now - last);
    last = now;
    if (running) requestAnimationFrame(tick);
  };
  const [first, ...rest] = FrameRatePath;
  if (first !== undefined) map.jumpTo({ center: [...first.center], zoom: first.zoom });
  requestAnimationFrame(tick);
  try {
    for (const step of rest) {
      const moved = new Promise<void>((resolve) => map.once('moveend', () => resolve()));
      // essential: the check moves the map even when the system asks for less motion.
      map.easeTo({
        center: [...step.center],
        zoom: step.zoom,
        duration: step.durationMs,
        essential: true,
      });
      await moved;
    }
  } finally {
    running = false;
  }
  return frameRateResult(intervals, airports);
}
