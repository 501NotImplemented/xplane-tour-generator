/**
 * How to tell a sight from the air (plan, section 22, ideas from AiROGUIDE,
 * item 4): a cue of its kind ("walls and towers, often on a hill") and the
 * one size that helps for that kind: a summit's elevation, a tower's
 * height, a dam's length, a lake's area. From Wikidata only, nothing made
 * up; the words are the UI's (`sights.look.*`).
 */
import type { Sight, SightSize } from './leg-sights';
import { SightKind } from './sights.constants';
import { metersToFeet } from '../units.constants';

export const SightMeasureKind = {
  elevation: 'elevation',
  height: 'height',
  length: 'length',
  area: 'area',
} as const;
export type SightMeasureKind = (typeof SightMeasureKind)[keyof typeof SightMeasureKind];

export interface SightMeasure {
  readonly kind: SightMeasureKind;
  /** Meters for elevation, height and length; square kilometers for area. */
  readonly value: number;
  /** Elevation and height in feet too. */
  readonly feet: number | null;
}

/** Which sizes tell each kind, the best first. */
const MeasuresOf: Readonly<Record<SightKind, readonly (keyof SightSize)[]>> = {
  [SightKind.mountain]: ['elevationM'],
  [SightKind.volcano]: ['elevationM'],
  [SightKind.tower]: ['heightM'],
  [SightKind.lighthouse]: ['heightM'],
  [SightKind.monument]: ['heightM'],
  [SightKind.cathedral]: ['heightM'],
  [SightKind.powerPlant]: ['heightM'],
  [SightKind.waterfall]: ['heightM'],
  [SightKind.bridge]: ['lengthM'],
  [SightKind.dam]: ['lengthM', 'heightM'],
  [SightKind.lake]: ['areaM2'],
  [SightKind.reservoir]: ['areaM2'],
  [SightKind.island]: ['areaM2'],
  [SightKind.nationalPark]: ['areaM2'],
  [SightKind.castle]: [],
  [SightKind.palace]: [],
  [SightKind.fortress]: [],
  [SightKind.ruins]: [],
  [SightKind.monastery]: [],
};

const SquareMetersPerSquareKm = 1_000_000;
/** Sizes are rounded to two significant digits: a cue, not a survey. */
const Significant = 2;
const round = (value: number) => Number(value.toPrecision(Significant));

/** The size worth telling for the sight's kind; null when Wikidata gives none. */
export function sightMeasure(sight: Pick<Sight, 'kind' | 'size'>): SightMeasure | null {
  for (const field of MeasuresOf[sight.kind]) {
    const raw = sight.size?.[field];
    if (raw === undefined) continue;
    switch (field) {
      case 'elevationM':
        return {
          kind: SightMeasureKind.elevation,
          value: Math.round(raw),
          feet: Math.round(metersToFeet(raw)),
        };
      case 'heightM':
        return { kind: SightMeasureKind.height, value: round(raw), feet: round(metersToFeet(raw)) };
      case 'lengthM':
        return { kind: SightMeasureKind.length, value: round(raw), feet: null };
      case 'areaM2':
        return {
          kind: SightMeasureKind.area,
          value: round(raw / SquareMetersPerSquareKm),
          feet: null,
        };
    }
  }
  return null;
}

const MetersPerKm = 1000;
/** Lengths from this many meters are told in kilometers. */
const KmFromMeters = 1000;
const KmDecimals = 1;

/**
 * "walls and towers, often on a hill or by water · 45 m (150 ft) high":
 * the cue and the size, in the words `t` gives for `sights.look.*` and
 * `sights.measure.*` (filled here, so a plain lookup will do).
 */
export function sightLookText(
  sight: Pick<Sight, 'kind' | 'size'>,
  t: (key: string) => string,
  language: string,
): string {
  const number = (value: number, decimals = 0) =>
    new Intl.NumberFormat(language, { maximumFractionDigits: decimals }).format(value);
  const fill = (key: string, value: string, feet: number | null) =>
    t(key)
      .replace('{{value}}', value)
      .replace('{{feet}}', feet === null ? '' : number(feet));
  const cue = t(`sights.look.${sight.kind}`);
  const measure = sightMeasure(sight);
  if (measure === null) return cue;
  let size: string;
  switch (measure.kind) {
    case SightMeasureKind.length:
      size =
        measure.value >= KmFromMeters
          ? fill('sights.measure.lengthKm', number(measure.value / MetersPerKm, KmDecimals), null)
          : fill('sights.measure.lengthM', number(measure.value), null);
      break;
    default:
      size = fill(`sights.measure.${measure.kind}`, number(measure.value), measure.feet);
  }
  return `${cue} · ${size}`;
}
