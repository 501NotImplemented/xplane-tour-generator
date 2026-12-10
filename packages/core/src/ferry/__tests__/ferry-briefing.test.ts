import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FuelUnit,
  PerformanceSource,
  type AircraftPerformance,
} from '../../aircraft/aircraft-performance';
import { customsData } from '../../customs/customs';
import { AircraftClassId, AircraftClasses } from '../../generator/generator.constants';
import type { GeneratorAirport } from '../../generator/generator-types';
import { CommonKey } from '../../i18n/i18n.constants';
import {
  FerryAssumption,
  FerryBriefingKey,
  FerryMissing,
  ferryBriefing,
  ferryBriefingMarkdown,
  fillText,
} from '../ferry-briefing';
import { FerryWarning, StopClass, StopPurpose, planFerry } from '../ferry-route';

const airport = (
  ident: string,
  latitude: number,
  longitude: number,
  isoCountry: string,
): GeneratorAirport => ({
  ident,
  name: ident,
  latitude,
  longitude,
  kind: 'land',
  closed: false,
  isoCountry,
  airportType: 'medium_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [{ lengthMeters: 1500, surface: 'asphalt' }],
});
const wick = airport('EGPC', 58.459, -3.093, 'GB');
const keflavik = airport('BIKF', 63.985, -22.605, 'IS');
const narsarsuaq = airport('BGBW', 61.161, -45.426, 'GL');
const gooseBay = airport('CYYR', 53.319, -60.426, 'CA');
const unset = { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null };
const twin: AircraftPerformance = {
  name: 'Baron',
  aircraftType: null,
  source: PerformanceSource.manual,
  fileName: null,
  fuelUnit: FuelUnit.pounds,
  jetFuel: false,
  usableFuel: 900,
  taxiFuel: null,
  cruise: { speedKts: 190, fuelFlowPerHour: 180 },
  climb: unset,
  descent: { speedKts: 180, fuelFlowPerHour: 120, verticalSpeedFpm: 500 },
  minRunwayFeet: null,
};
const aircraft = AircraftClasses[AircraftClassId.lightPiston];
const plan = planFerry(wick, gooseBay, [wick, keflavik, narsarsuaq, gooseBay], twin, aircraft, {
  customs: customsData([]),
  at: new Date('2026-06-01T08:00:00Z'),
});

/** common.json flattened to "a.b.c" keys. */
function flatten(tree: Record<string, unknown>, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (typeof value === 'string') flat.set(path, value);
    else
      for (const [inner, text] of flatten(value as Record<string, unknown>, path))
        flat.set(inner, text);
  }
  return flat;
}
const english = flatten(
  JSON.parse(
    readFileSync(new URL('../../../../../locales/en/common.json', import.meta.url), 'utf8'),
  ) as Record<string, unknown>,
);

describe('ferry briefing', () => {
  it('lists every assumption with its numbers and every value the profile lacks', () => {
    const briefing = ferryBriefing(plan, twin);
    expect(briefing.assumptions.map((item) => item.code)).toEqual(Object.values(FerryAssumption));
    expect(
      briefing.assumptions.find((item) => item.code === FerryAssumption.reserve)?.values,
    ).toMatchObject({
      minutes: 45,
      percent: 10,
      fuel: 135,
      unit: 'lbs',
    });
    expect(briefing.missing).toEqual([
      FerryMissing.taxiFuel,
      FerryMissing.minRunway,
      FerryMissing.aircraftType,
      FerryMissing.climb,
    ]);
  });

  it('has a common.json text for every key it can use', () => {
    const keys: string[] = [
      ...Object.values(FerryBriefingKey).flatMap((key) => (typeof key === 'string' ? [key] : [])),
      ...Object.values(FerryAssumption).map(FerryBriefingKey.assumption),
      ...Object.values(FerryMissing).map(FerryBriefingKey.missing),
      ...Object.values(StopPurpose).map(FerryBriefingKey.purpose),
      ...Object.values(StopClass).map(FerryBriefingKey.stopClass),
      ...Object.values(FerryWarning).map(FerryBriefingKey.warning),
    ];
    const known = new Set<string>(Object.values(CommonKey));
    for (const key of keys) {
      expect(english.has(key), key).toBe(true);
      expect(known.has(key), key).toBe(true);
    }
  });

  it('writes the briefing as Markdown with nothing left unfilled', () => {
    const text = (key: string, values?: Readonly<Record<string, string | number>>) =>
      fillText(english.get(key) ?? `!${key}`, values);
    const markdown = ferryBriefingMarkdown(plan, ferryBriefing(plan, twin), text, 'lbs');
    expect(markdown).toContain('EGPC – BIKF – BGBW – CYYR');
    expect(markdown).toContain('## Assumptions');
    expect(markdown).toContain('Taxi fuel: none is counted.');
    expect(markdown).toContain('Fuel not verified.');
    expect(markdown).not.toMatch(/\{\{|!ferry/);
  });
});
