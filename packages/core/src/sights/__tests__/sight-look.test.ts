import { describe, expect, it } from 'vitest';
import { sightLookText, sightMeasure } from '../sight-look';
import { SightKind } from '../sights.constants';

describe('sightMeasure', () => {
  it('tells a summit by its elevation in meters and feet', () => {
    expect(sightMeasure({ kind: SightKind.mountain, size: { elevationM: 4477.54 } })).toEqual({
      kind: 'elevation',
      value: 4478,
      feet: 14690,
    });
  });

  it('rounds a tower, a dam and a lake to two digits', () => {
    expect(sightMeasure({ kind: SightKind.tower, size: { heightM: 368 } })).toEqual({
      kind: 'height',
      value: 370,
      feet: 1200,
    });
    expect(sightMeasure({ kind: SightKind.dam, size: { heightM: 220 } })?.kind).toBe('height');
    expect(sightMeasure({ kind: SightKind.dam, size: { lengthM: 1234, heightM: 220 } })).toEqual({
      kind: 'length',
      value: 1200,
      feet: null,
    });
    expect(sightMeasure({ kind: SightKind.lake, size: { areaM2: 581_300_000 } })).toEqual({
      kind: 'area',
      value: 580,
      feet: null,
    });
  });

  it('has none for a kind without a telling size, or without sizes', () => {
    expect(sightMeasure({ kind: SightKind.castle, size: { heightM: 30 } })).toBeNull();
    expect(sightMeasure({ kind: SightKind.tower })).toBeNull();
  });
});

describe('sightLookText', () => {
  const words: Record<string, string> = {
    'sights.look.dam': 'a wall',
    'sights.look.castle': 'walls and towers',
    'sights.measure.lengthKm': '{{value}} km long',
    'sights.measure.height': '{{value}} m ({{feet}} ft) high',
  };
  const t = (key: string) => words[key] ?? key;

  it('joins the cue and the size', () => {
    expect(sightLookText({ kind: SightKind.dam, size: { lengthM: 1234 } }, t, 'en')).toBe(
      'a wall · 1.2 km long',
    );
    expect(sightLookText({ kind: SightKind.dam, size: { heightM: 220 } }, t, 'en')).toBe(
      'a wall · 220 m (720 ft) high',
    );
  });

  it('is the cue alone without a telling size', () => {
    expect(sightLookText({ kind: SightKind.castle }, t, 'en')).toBe('walls and towers');
  });
});
