import { describe, expect, it } from 'vitest';
import { RuleOutcome, ValidationRule, type FlightRecord, type TrackPoint } from '@xtour/core';
import { segmentPoints, trackBounds, trackFeatures } from '../flight-track-layers';

const track: TrackPoint[] = Array.from({ length: 10 }, (_, second) => [
  second * 10,
  50 + second / 100,
  8,
  5000,
  120,
  0,
  0,
  110,
]);

const flight = (rules: NonNullable<FlightRecord['validation']>['rules']) =>
  ({ track, validation: { rules } }) as unknown as FlightRecord;

describe('flight track on the map', () => {
  it('takes the points of a segment, and the neighbours of a single moment', () => {
    expect(segmentPoints(track, { fromSeconds: 30, toSeconds: 50 }).map((p) => p[0])).toEqual([
      30, 40, 50,
    ]);
    expect(segmentPoints(track, { fromSeconds: 40, toSeconds: 40 }).map((p) => p[0])).toEqual([
      30, 40, 50,
    ]);
    expect(segmentPoints(track, { fromSeconds: 500, toSeconds: 600 })).toEqual([]);
  });

  it('draws the track and a red line per failed rule with a segment', () => {
    const features = trackFeatures(
      flight([
        {
          rule: ValidationRule.altitudeBand,
          outcome: RuleOutcome.fail,
          detail: '9000 ft',
          segment: { fromSeconds: 20, toSeconds: 60 },
        },
        { rule: ValidationRule.departure, outcome: RuleOutcome.pass, detail: 'AAAA' },
        { rule: ValidationRule.waypoints, outcome: RuleOutcome.fail, detail: 'MID' },
      ]),
    );
    expect(features.track.features[0]?.geometry.coordinates).toHaveLength(10);
    expect(features.broken.features).toHaveLength(1);
    expect(features.broken.features[0]?.properties.rule).toBe(ValidationRule.altitudeBand);
    expect(features.broken.features[0]?.geometry.coordinates).toHaveLength(5);
    expect(trackBounds(features)).toEqual([8, 50, 8, 50.09]);
    expect(trackFeatures(undefined).track.features).toEqual([]);
  });
});
