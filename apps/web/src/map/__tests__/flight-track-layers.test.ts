import { describe, expect, it } from 'vitest';
import { RuleOutcome, ValidationRule, type FlightRecord, type TrackPoint } from '@xtour/core';
import {
  replayFeatures,
  segmentPoints,
  trackBounds,
  trackFeatures,
  trackPieces,
} from '../flight-track-layers';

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

  it('cuts the track in pieces coloured by their height', () => {
    const climbing = Array.from({ length: 10 }, (_, second): TrackPoint => [
      second * 10,
      50,
      8,
      1000 + second * 100,
      120,
      0,
      0,
      110,
    ]);
    const pieces = trackPieces(climbing);
    expect(pieces).toHaveLength(9);
    expect(pieces[0]?.properties.level).toBeCloseTo(50 / 900);
    expect(pieces.at(-1)?.properties.level).toBeCloseTo(850 / 900);
    expect(pieces[1]?.geometry.coordinates[0]).toEqual(pieces[0]?.geometry.coordinates[1]);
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
    expect(features.track.features.flatMap((piece) => piece.geometry.coordinates)).toHaveLength(18);
    expect(features.broken.features).toHaveLength(1);
    expect(features.broken.features[0]?.properties.rule).toBe(ValidationRule.altitudeBand);
    expect(features.broken.features[0]?.geometry.coordinates).toHaveLength(5);
    expect(trackBounds(features)).toEqual([8, 50, 8, 50.09]);
    expect(trackFeatures(undefined).track.features).toEqual([]);
  });

  it('puts the replayed aircraft on the map, grey in a gap', () => {
    expect(replayFeatures(undefined).features).toEqual([]);
    const [feature] = replayFeatures({
      seconds: 5,
      latitude: 50,
      longitude: 24,
      altitudeFeet: 3000,
      groundSpeedKnots: 120,
      headingTrue: 90,
      indicatedAirspeedKnots: null,
      onGround: false,
      gap: true,
    }).features;
    expect(feature?.geometry.coordinates).toEqual([24, 50]);
    expect(feature?.properties.gap).toBe(true);
  });
});
