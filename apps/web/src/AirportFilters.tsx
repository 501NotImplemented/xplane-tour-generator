/**
 * Filters under the airport search: kind, runway surface and length,
 * country and a few flags. They narrow the typeahead; with no words typed,
 * they list matching airports on their own (longest runway first).
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, FeetPerMeter, SurfaceGroup, type AirportSearchFilters } from '@xtour/core';
import { CountryCodeLength, RunwayFeetChoices } from './airport-filters.constants';

/** What the controls hold; turned into AirportSearchFilters by `toSearchFilters`. */
export interface FilterState {
  readonly kind: string;
  readonly surface: '' | SurfaceGroup;
  readonly minRunwayFeet: number;
  readonly country: string;
  readonly openOnly: boolean;
  readonly installedOnly: boolean;
  readonly scheduledOnly: boolean;
}

export const NoFilters: FilterState = {
  kind: '',
  surface: '',
  minRunwayFeet: 0,
  country: '',
  openOnly: false,
  installedOnly: false,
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
    ...(state.minRunwayFeet > 0
      ? { minRunwayMeters: Math.floor(state.minRunwayFeet / FeetPerMeter) }
      : {}),
    ...(country.length === CountryCodeLength ? { countries: [country] } : {}),
    ...(state.openOnly ? { openOnly: true } : {}),
    ...(state.installedOnly ? { installedOnly: true } : {}),
    ...(state.scheduledOnly ? { scheduledOnly: true } : {}),
  };
}

export function AirportFilters({
  value,
  onChange,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
}) {
  const { t } = useTranslation();
  const set = (change: Partial<FilterState>) => onChange({ ...value, ...change });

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
        value={value.minRunwayFeet}
        onChange={(event) => set({ minRunwayFeet: Number(event.target.value) })}
      >
        {RunwayFeetChoices.map((feet) => (
          <option key={feet} value={feet}>
            {feet === 0
              ? t(CommonKey.airportsMinRunwayAny)
              : t(CommonKey.airportsMinRunwayFeet, { feet })}
          </option>
        ))}
      </select>
      <input
        className="country"
        value={value.country}
        maxLength={CountryCodeLength}
        placeholder={t(CommonKey.airportsCountry)}
        aria-label={t(CommonKey.airportsCountry)}
        title={t(CommonKey.airportsCountryHint)}
        onChange={(event) => set({ country: event.target.value })}
      />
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
