import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import i18next, { type TFunction } from 'i18next';
import { LengthUnit, toMeters } from '@xtour/core';
import {
  DefaultLengthUnit,
  RunwayChoices,
  formatRunway,
  nearestRunwayChoice,
  parseLengthUnit,
} from '../length-unit';

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${String(values['length'])} ${String(values['symbol'])}` : key) as unknown as TFunction;

describe('length unit', () => {
  it('reads a stored unit and falls back to feet', () => {
    expect(parseLengthUnit(LengthUnit.meters)).toBe(LengthUnit.meters);
    expect(parseLengthUnit(null)).toBe(DefaultLengthUnit);
    expect(parseLengthUnit('yards')).toBe(DefaultLengthUnit);
    expect(DefaultLengthUnit).toBe(LengthUnit.feet);
  });

  it('formats a runway in the chosen unit', () => {
    expect(formatRunway(3305, LengthUnit.feet, t)).toBe('10843 units.feet');
    expect(formatRunway(3305, LengthUnit.meters, t)).toBe('3305 units.meters');
  });

  it('groups the digits with the real translations (no `unit` value for Intl to choke on)', async () => {
    const english = JSON.parse(
      await readFile(path.join(import.meta.dirname, '../../../../locales/en/common.json'), 'utf8'),
    ) as Record<string, unknown>;
    const i18n = i18next.createInstance();
    await i18n.init({
      lng: 'en',
      resources: { en: { common: english } },
      defaultNS: 'common',
      interpolation: { escapeValue: false },
    });
    expect(formatRunway(3305, LengthUnit.feet, i18n.t)).toBe('10,843 ft');
    expect(formatRunway(3305, LengthUnit.meters, i18n.t)).toBe('3,305 m');
  });

  it('offers a minimum that keeps 350 m An-2 agricultural strips in both units', () => {
    const anTwoStrip = 350;
    for (const unit of Object.values(LengthUnit)) {
      const keeping = RunwayChoices[unit].filter(
        (choice) => choice > 0 && toMeters(choice, unit) <= anTwoStrip,
      );
      expect(keeping.length).toBeGreaterThan(0);
    }
  });

  it('offers "any" first in both units', () => {
    expect(RunwayChoices[LengthUnit.feet][0]).toBe(0);
    expect(RunwayChoices[LengthUnit.meters][0]).toBe(0);
  });

  it('keeps the filter close to its length when the unit changes', () => {
    const fiveThousandFeet = toMeters(5000, LengthUnit.feet);
    expect(nearestRunwayChoice(fiveThousandFeet, LengthUnit.meters)).toBe(1500);
    expect(nearestRunwayChoice(1500, LengthUnit.feet)).toBe(toMeters(5000, LengthUnit.feet));
    expect(nearestRunwayChoice(0, LengthUnit.meters)).toBe(0);
  });

  it('lands on a value the new unit offers', () => {
    for (const meters of [10, 700, 2000, 9000]) {
      const result = nearestRunwayChoice(meters, LengthUnit.meters);
      expect(RunwayChoices[LengthUnit.meters].map((m) => toMeters(m, LengthUnit.meters))).toContain(
        result,
      );
    }
  });
});
