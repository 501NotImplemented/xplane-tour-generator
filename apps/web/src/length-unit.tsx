/**
 * The unit runway lengths are shown in, feet or meters. One choice for the
 * whole window (list, map popup and tooltip, runway filter), switched next to
 * the runway filter and kept in local storage, like the base map: it is a
 * view preference, not a setting the server needs.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { CommonKey, LengthUnit, metersIn, toMeters } from '@xtour/core';
import { RunwayChoices } from './airport-filters.constants';

const StorageKey = 'xtour.lengthUnit';
export const DefaultLengthUnit: LengthUnit = LengthUnit.feet;

export { RunwayChoices };

const UnitLabel = {
  [LengthUnit.feet]: CommonKey.unitFeet,
  [LengthUnit.meters]: CommonKey.unitMeters,
} as const;

export function parseLengthUnit(value: string | null): LengthUnit {
  return (Object.values(LengthUnit) as string[]).includes(value ?? '')
    ? (value as LengthUnit)
    : DefaultLengthUnit;
}

/** The unit's symbol in the UI language (ft, m; фт, м). */
export function unitLabel(unit: LengthUnit, t: TFunction): string {
  return t(UnitLabel[unit]);
}

/**
 * A runway length for reading: "10,843 ft" or "3 305 м". The symbol's
 * variable must not be called `unit`: i18next hands the call's values to
 * Intl.NumberFormat as options, and `unit: 'ft'` makes it fail, so the number
 * would come out ungrouped.
 */
export function formatRunway(meters: number, unit: LengthUnit, t: TFunction): string {
  return t(CommonKey.unitLength, { length: metersIn(meters, unit), symbol: unitLabel(unit, t) });
}

/**
 * The filter's minimum runway after a change of unit: the offered length
 * closest to the current one, so "5000 ft" becomes "1500 m", not "any".
 * Returns meters, as the filter keeps them.
 */
export function nearestRunwayChoice(minimumMeters: number, unit: LengthUnit): number {
  if (minimumMeters <= 0) return 0;
  const choices = RunwayChoices[unit].filter((choice) => choice > 0);
  const best = choices.reduce((closest, choice) =>
    Math.abs(toMeters(choice, unit) - minimumMeters) <
    Math.abs(toMeters(closest, unit) - minimumMeters)
      ? choice
      : closest,
  );
  return toMeters(best, unit);
}

interface LengthUnitState {
  readonly unit: LengthUnit;
  readonly setUnit: (unit: LengthUnit) => void;
}

const LengthUnitContext = createContext<LengthUnitState>({
  unit: DefaultLengthUnit,
  setUnit: () => undefined,
});

export function LengthUnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnit] = useState<LengthUnit>(() =>
    parseLengthUnit(localStorage.getItem(StorageKey)),
  );
  useEffect(() => localStorage.setItem(StorageKey, unit), [unit]);
  return <LengthUnitContext value={{ unit, setUnit }}>{children}</LengthUnitContext>;
}

export function useLengthUnit(): LengthUnitState {
  return useContext(LengthUnitContext);
}
