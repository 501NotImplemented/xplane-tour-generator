/**
 * Filters under the airport search: kind, runway surface and length,
 * country and a few flags. They narrow the typeahead; with no words typed,
 * they list matching airports on their own (longest runway first).
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  LengthUnit,
  SurfaceGroup,
  toMeters,
  type AirportSearchFilters,
  type CountrySummary,
} from '@xtour/core';
import { api } from './api-client';
import { CountryCodeLength } from './airport-filters.constants';
import { useSceneryFolders } from './scenery-folders';
import { RunwayChoices, nearestRunwayChoice, unitLabel, useLengthUnit } from './length-unit';

/** What the controls hold; turned into AirportSearchFilters by `toSearchFilters`. */
export interface FilterState {
  readonly kind: string;
  readonly surface: '' | SurfaceGroup;
  /** Meters; the control shows it in the chosen unit. */
  readonly minRunwayMeters: number;
  /** ISO 3166-1 alpha-2, or '' for any. */
  readonly country: string;
  readonly openOnly: boolean;
  readonly installedOnly: boolean;
  /** Scenery downloaded, not installed. */
  readonly toInstallOnly: boolean;
  readonly scheduledOnly: boolean;
}

export const NoFilters: FilterState = {
  kind: '',
  surface: '',
  minRunwayMeters: 0,
  country: '',
  openOnly: false,
  installedOnly: false,
  toInstallOnly: false,
  scheduledOnly: false,
};

const Kinds = ['land', 'seaplane-base', 'heliport'] as const;
const KindLabel = {
  land: CommonKey.airportsKindLand,
  'seaplane-base': CommonKey.airportsKindSeaplane,
  heliport: CommonKey.airportsKindHeliport,
} as const;
const SurfaceLabel = {
  paved: CommonKey.airportsSurfacePaved,
  unpaved: CommonKey.airportsSurfaceUnpaved,
  water: CommonKey.airportsSurfaceWater,
} as const;

export function toSearchFilters(state: FilterState): AirportSearchFilters {
  const country = state.country.trim().toUpperCase();
  return {
    ...(state.kind === '' ? {} : { kinds: [state.kind] }),
    ...(state.surface === '' ? {} : { surfaces: SurfaceGroup[state.surface] }),
    ...(state.minRunwayMeters > 0 ? { minRunwayMeters: state.minRunwayMeters } : {}),
    ...(country.length === CountryCodeLength ? { countries: [country] } : {}),
    ...(state.openOnly ? { openOnly: true } : {}),
    ...(state.installedOnly ? { installedOnly: true } : {}),
    ...(state.toInstallOnly ? { toInstallOnly: true } : {}),
    ...(state.scheduledOnly ? { scheduledOnly: true } : {}),
  };
}

export function AirportFilters({
  value,
  onChange,
  refreshedAt,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  /** The list of countries is read again after each refresh of the database. */
  refreshedAt: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const countries = useCountryOptions(i18n.language, refreshedAt);
  const { unit, setUnit } = useLengthUnit();
  const { status: folders } = useSceneryFolders();
  const set = (change: Partial<FilterState>) => onChange({ ...value, ...change });
  const changeUnit = (next: LengthUnit) => {
    setUnit(next);
    set({ minRunwayMeters: nearestRunwayChoice(value.minRunwayMeters, next) });
  };

  return (
    <div className="filters">
      <select
        aria-label={t(CommonKey.airportsKind)}
        value={value.kind}
        onChange={(event) => set({ kind: event.target.value })}
      >
        <option value="">{t(CommonKey.airportsKindAny)}</option>
        {Kinds.map((kind) => (
          <option key={kind} value={kind}>
            {t(KindLabel[kind])}
          </option>
        ))}
      </select>
      <select
        aria-label={t(CommonKey.airportsSurface)}
        value={value.surface}
        onChange={(event) => set({ surface: event.target.value as FilterState['surface'] })}
      >
        <option value="">{t(CommonKey.airportsSurfaceAny)}</option>
        {(Object.keys(SurfaceGroup) as SurfaceGroup[]).map((group) => (
          <option key={group} value={group}>
            {t(SurfaceLabel[group])}
          </option>
        ))}
      </select>
      <select
        aria-label={t(CommonKey.airportsMinRunway)}
        value={value.minRunwayMeters}
        onChange={(event) => set({ minRunwayMeters: Number(event.target.value) })}
      >
        {RunwayChoices[unit].map((length) => (
          <option key={length} value={toMeters(length, unit)}>
            {length === 0
              ? t(CommonKey.airportsMinRunwayAny)
              : t(CommonKey.airportsMinRunwayLength, { length, symbol: unitLabel(unit, t) })}
          </option>
        ))}
      </select>
      <span className="unit-switch" role="group" aria-label={t(CommonKey.unitSwitch)}>
        {Object.values(LengthUnit).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === unit}
            onClick={() => changeUnit(option)}
          >
            {unitLabel(option, t)}
          </button>
        ))}
      </span>
      <select
        aria-label={t(CommonKey.airportsCountry)}
        value={value.country}
        onChange={(event) => set({ country: event.target.value })}
      >
        <option value="">{t(CommonKey.airportsCountryAny)}</option>
        {countries.map((country) => (
          <option key={country.code} value={country.code}>
            {t(CommonKey.airportsCountryOption, {
              name: country.name,
              count: country.airportCount,
            })}
          </option>
        ))}
      </select>
      <label>
        <input
          type="checkbox"
          checked={value.openOnly}
          onChange={(event) => set({ openOnly: event.target.checked })}
        />{' '}
        {t(CommonKey.airportsOpenOnly)}
      </label>
      <label>
        <input
          type="checkbox"
          checked={value.installedOnly}
          onChange={(event) => set({ installedOnly: event.target.checked })}
        />{' '}
        {t(CommonKey.airportsInstalledOnly)}
      </label>
      {((folders?.folders.length ?? 0) > 0 || value.toInstallOnly) && (
        <label>
          <input
            type="checkbox"
            checked={value.toInstallOnly}
            onChange={(event) => set({ toInstallOnly: event.target.checked })}
          />{' '}
          {t(CommonKey.airportsToInstallOnly)}
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={value.scheduledOnly}
          onChange={(event) => set({ scheduledOnly: event.target.checked })}
        />{' '}
        {t(CommonKey.airportsScheduledOnly)}
      </label>
    </div>
  );
}

/**
 * Countries that have airports, named in the UI language (Intl.DisplayNames
 * knows every ISO code; OurAirports' English name is the fallback) and
 * sorted by that name.
 */
export function useCountryOptions(
  language: string,
  refreshedAt: string | undefined,
): CountrySummary[] {
  const [countries, setCountries] = useState<CountrySummary[]>([]);
  useEffect(() => {
    void api
      .countries()
      .then(setCountries)
      .catch(() => undefined);
  }, [refreshedAt]);
  return useMemo(() => {
    let names: Intl.DisplayNames | undefined;
    try {
      names = new Intl.DisplayNames([language], { type: 'region', fallback: 'none' });
    } catch {
      names = undefined;
    }
    const collator = new Intl.Collator(language);
    return countries
      .map((country) => ({ ...country, name: names?.of(country.code) ?? country.name }))
      .sort((a, b) => collator.compare(a.name, b.name));
  }, [countries, language]);
}
