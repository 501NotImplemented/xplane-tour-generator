/**
 * The pilot's passport: a stamp for every country landed in, with the
 * day and airport of the first landing, and how many countries of each
 * continent have one. From the logbook and the recorder; local only.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type PassportStamp } from '@xtour/core';
import { badgeHue } from './airline-view';
import { continentTally } from './passport-view';
import { ContinentKeys } from './TourFilters';
import { countryNamer } from './tour-list-view';

export function Passport({ stamps }: { stamps: readonly PassportStamp[] }) {
  const { t, i18n } = useTranslation();
  if (stamps.length === 0) return null;
  const country = countryNamer(i18n.language);
  const day = (value: string) =>
    value === ''
      ? ''
      : new Date(`${value}T12:00:00Z`).toLocaleDateString(i18n.language, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
  return (
    <>
      <h3>{t(CommonKey.statisticsPassport)}</h3>
      <p className="muted small">{t(CommonKey.statisticsPassportIntro)}</p>
      <ul className="passport-continents">
        {continentTally(stamps).map((tally) => (
          <li key={tally.continent}>
            {t(CommonKey.statisticsPassportContinent, {
              continent: t(ContinentKeys[tally.continent]),
              stamped: tally.stamped,
              total: tally.total,
            })}
            <progress max={tally.total} value={tally.stamped} />
          </li>
        ))}
      </ul>
      <ol className="passport-stamps">
        {stamps.map((stamp) => (
          <li
            key={stamp.country}
            className="passport-stamp"
            style={{ '--stamp-hue': badgeHue(stamp.country) } as React.CSSProperties}
            title={t(CommonKey.statisticsPassportCounts, {
              landings: stamp.landings,
              airports: stamp.airports,
            })}
          >
            <span className="passport-code">{stamp.country}</span>
            <span className="passport-country">{country(stamp.country)}</span>
            <span className="passport-first">
              {stamp.airport} · {day(stamp.day)}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
