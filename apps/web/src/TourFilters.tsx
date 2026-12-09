/**
 * The tour list's filters: whose tours (a switch with counts), continent,
 * countries (several, with a search), route type, aircraft, status and
 * length, each value with the number of tours it would give; the set
 * conditions as chips that remove them one by one.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type TourStatus, type TourSummary, type TourType } from '@xtour/core';
import { AircraftClassKeys } from './generator-form';
import { Continent } from './country-continents';
import {
  filterChips,
  isFiltered,
  NoTourFilter,
  offeredCountries,
  tourBand,
  TourBands,
  tourFacetCounts,
  tourFacets,
  TourSort,
  TourSource,
  withoutChip,
  type FilterChip,
  type TourBand,
  type TourBandKey,
  type TourListFilter,
} from './tour-list-view';
import { statusText } from './tour-view';

const SourceKeys: Readonly<Record<TourSource, CommonKey>> = {
  [TourSource.all]: CommonKey.toursSourceAll,
  [TourSource.mine]: CommonKey.toursSourceMine,
  [TourSource.community]: CommonKey.toursSourceCommunity,
};

export const ContinentKeys: Readonly<Record<Continent, CommonKey>> = {
  [Continent.europe]: CommonKey.toursContinentEU,
  [Continent.asia]: CommonKey.toursContinentAS,
  [Continent.africa]: CommonKey.toursContinentAF,
  [Continent.northAmerica]: CommonKey.toursContinentNA,
  [Continent.southAmerica]: CommonKey.toursContinentSA,
  [Continent.oceania]: CommonKey.toursContinentOC,
  [Continent.antarctica]: CommonKey.toursContinentAN,
};

const BandLabelKeys: Readonly<Record<TourBandKey, CommonKey>> = {
  legs: CommonKey.toursFilterLegs,
  days: CommonKey.toursFilterDays,
  distance: CommonKey.toursFilterDistance,
};

/** "1–5", "≤ 1", "21+": a band of whole numbers (legs, days). */
function countRange(range: TourBand): string {
  if (range.below === null) return `${range.min}+`;
  const last = range.below - 1;
  if (range.min === 0) return `≤ ${last}`;
  return range.min === last ? `${last}` : `${range.min}–${last}`;
}

/** "< 300", "300–1000", "3000+": a band of distances. */
function distanceRange(range: TourBand): string {
  if (range.below === null) return `${range.min}+`;
  return range.min === 0 ? `< ${range.below}` : `${range.min}–${range.below}`;
}

/** Chosen countries named in the picker's button; more are counted. */
const NamedCountries = 2;

const withCount = (text: string, count: number | undefined): string => `${text} (${count ?? 0})`;

export function TourFilters({
  tours,
  filter,
  onFilter,
  sort,
  onSort,
  sortKeys,
  typeKeys,
  countryName,
}: {
  /** The tours the search and favorites keep. */
  tours: readonly TourSummary[];
  filter: TourListFilter;
  onFilter: (filter: TourListFilter) => void;
  sort: TourSort;
  onSort: (sort: TourSort) => void;
  sortKeys: Readonly<Record<TourSort, CommonKey>>;
  typeKeys: Readonly<Record<TourType, CommonKey>>;
  countryName: (code: string) => string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const facets = useMemo(
    () => tourFacets(tours, countryName, language),
    [tours, countryName, language],
  );
  const counts = useMemo(() => tourFacetCounts(tours, filter), [tours, filter]);
  const set = (change: Partial<TourListFilter>) => onFilter({ ...filter, ...change });

  const bandText = (key: TourBandKey, range: TourBand): string =>
    key === 'distance'
      ? t(CommonKey.toursBandNm, { range: distanceRange(range) })
      : countRange(range);

  const chipText = (chip: FilterChip): string => {
    switch (chip.key) {
      case 'continent':
        return t(ContinentKeys[chip.value as Continent]);
      case 'countries':
        return countryName(chip.value);
      case 'type':
        return t(typeKeys[chip.value as TourType]);
      case 'aircraftClass':
        return t(AircraftClassKeys[chip.value as keyof typeof AircraftClassKeys]);
      case 'status':
        return statusText(chip.value as TourStatus, t);
      case 'legs':
      case 'days':
      case 'distance': {
        const range = tourBand(chip.key, chip.value);
        return `${t(BandLabelKeys[chip.key])}: ${range === undefined ? chip.value : bandText(chip.key, range)}`;
      }
      case 'source':
        return chip.value;
    }
  };

  /** A select over values with counts; a chosen value stays offered at 0. */
  const select = <V extends string>(
    label: CommonKey,
    value: V | '',
    values: readonly V[],
    countOf: ReadonlyMap<V, number>,
    text: (value: V) => string,
    choose: (value: V | '') => void,
  ) => (
    <label>
      {t(label)}
      <select value={value} onChange={(event) => choose(event.target.value as V | '')}>
        <option value="">{t(CommonKey.toursFilterAny)}</option>
        {[...new Set([...values, ...(value === '' ? [] : [value as V])])].map((option) => (
          <option key={option} value={option} disabled={(countOf.get(option) ?? 0) === 0}>
            {withCount(text(option), countOf.get(option))}
          </option>
        ))}
      </select>
    </label>
  );

  const bandSelect = (key: TourBandKey) =>
    select(
      BandLabelKeys[key],
      filter[key],
      TourBands[key].map((range) => range.id),
      counts[key],
      (id) => {
        const range = tourBand(key, id);
        return range === undefined ? id : bandText(key, range);
      },
      (id) => set({ [key]: id }),
    );

  const chips = filterChips(filter);

  return (
    <>
      <div
        className="tour-source unit-switch"
        role="group"
        aria-label={t(CommonKey.toursSourceLabel)}
      >
        {Object.values(TourSource).map((source) => (
          <button
            key={source}
            type="button"
            aria-pressed={filter.source === source}
            className={filter.source === source ? 'active' : undefined}
            onClick={() => set({ source })}
          >
            {t(SourceKeys[source])} <span className="count">{counts.sources.get(source) ?? 0}</span>
          </button>
        ))}
      </div>
      {tours.length > 1 && (
        <div className="tours-filters">
          {select(
            CommonKey.toursFilterContinent,
            filter.continent,
            facets.continents,
            counts.continents,
            (continent) => t(ContinentKeys[continent]),
            (continent) => set({ continent }),
          )}
          <CountryPicker
            countries={facets.countries}
            chosen={filter.countries}
            counts={counts.countries}
            continent={filter.continent}
            countryName={countryName}
            onChange={(countries) => set({ countries })}
          />
          {select(
            CommonKey.toursFilterType,
            filter.type,
            facets.types,
            counts.types,
            (type) => t(typeKeys[type]),
            (type) => set({ type }),
          )}
          {select(
            CommonKey.toursFilterAircraft,
            filter.aircraftClass,
            facets.aircraftClasses,
            counts.aircraftClasses,
            (id) => t(AircraftClassKeys[id]),
            (aircraftClass) => set({ aircraftClass }),
          )}
          {select(
            CommonKey.toursFilterStatus,
            filter.status,
            facets.statuses,
            counts.statuses,
            (status) => statusText(status, t),
            (status) => set({ status }),
          )}
          {bandSelect('legs')}
          {bandSelect('days')}
          {bandSelect('distance')}
          <label>
            {t(CommonKey.toursSort)}
            <select value={sort} onChange={(event) => onSort(event.target.value as TourSort)}>
              {Object.values(TourSort).map((value) => (
                <option key={value} value={value}>
                  {t(sortKeys[value])}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {chips.length > 0 && (
        <ul className="filter-chips">
          {chips.map((chip) => {
            const name = chipText(chip);
            return (
              <li key={`${chip.key}:${chip.value}`}>
                <button
                  type="button"
                  className="chip"
                  title={t(CommonKey.toursChipRemove, { name })}
                  aria-label={t(CommonKey.toursChipRemove, { name })}
                  onClick={() => onFilter(withoutChip(filter, chip))}
                >
                  {name} <span aria-hidden="true">✕</span>
                </button>
              </li>
            );
          })}
          {isFiltered({ ...filter, source: TourSource.all }) && (
            <li>
              <button
                type="button"
                className="link"
                onClick={() => onFilter({ ...NoTourFilter, source: filter.source })}
              >
                {t(CommonKey.toursFilterClear)}
              </button>
            </li>
          )}
        </ul>
      )}
    </>
  );
}

/** Several countries at once, found by typing; each with its tour count. */
function CountryPicker({
  countries,
  chosen,
  counts,
  continent,
  countryName,
  onChange,
}: {
  countries: readonly string[];
  chosen: readonly string[];
  continent: Continent | '';
  counts: ReadonlyMap<string, number>;
  countryName: (code: string) => string;
  onChange: (countries: readonly string[]) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const offered = offeredCountries(countries, { chosen, counts, continent, search, countryName });
  const summary =
    chosen.length === 0
      ? t(CommonKey.toursFilterAny)
      : chosen.length <= NamedCountries
        ? chosen.map(countryName).join(', ')
        : `${chosen.slice(0, NamedCountries).map(countryName).join(', ')} +${chosen.length - NamedCountries}`;
  const toggle = (code: string) =>
    onChange(chosen.includes(code) ? chosen.filter((c) => c !== code) : [...chosen, code]);
  return (
    <div className="country-picker">
      <span className="country-picker-label">{t(CommonKey.toursFilterCountries)}</span>
      <details>
        <summary>{summary}</summary>
        <div className="country-picker-panel">
          <input
            type="search"
            placeholder={t(CommonKey.toursCountriesSearch)}
            aria-label={t(CommonKey.toursCountriesSearch)}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {offered.length === 0 ? (
            <p className="muted">{t(CommonKey.toursCountriesNone)}</p>
          ) : (
            <ul>
              {offered.map((code) => (
                <li key={code}>
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.includes(code)}
                      onChange={() => toggle(code)}
                    />{' '}
                    {countryName(code)} <span className="muted">({counts.get(code) ?? 0})</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}
