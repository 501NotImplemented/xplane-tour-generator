import { describe, expect, it } from 'vitest';
import { FrameRateCheck, FrameRatePath, frameRateResult } from '../frame-rate';

describe('map frame-rate check', () => {
  it('passes when the average and the slow frames reach 50 a second', () => {
    const result = frameRateResult(Array<number>(100).fill(16), 40_000);
    expect(result).toEqual({
      frames: 100,
      averageFps: 63,
      slowFps: 63,
      airports: 40_000,
      passed: true,
    });
  });

  it('fails on a few slow frames that the average hides', () => {
    // 90 fast frames and 10 of 50 ms: the average is fine, the slowest 5 % are not.
    const result = frameRateResult(
      [...Array<number>(90).fill(10), ...Array<number>(10).fill(50)],
      1,
    );
    expect(result.averageFps).toBeGreaterThan(FrameRateCheck.targetFps);
    expect(result.slowFps).toBe(20);
    expect(result.passed).toBe(false);
  });

  it('reports nothing measured as a failure', () => {
    expect(frameRateResult([], 0)).toMatchObject({ frames: 0, passed: false });
  });

  it('moves over the map for about ten seconds, from a still start', () => {
    expect(FrameRatePath[0]?.durationMs).toBe(0);
    const total = FrameRatePath.reduce((sum, step) => sum + step.durationMs, 0);
    expect(total).toBeGreaterThanOrEqual(10_000);
  });
});
