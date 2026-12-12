/**
 * The pilot's passport: a stamp for every country landed in, with the
 * day and airport of the first landing, and how many countries of each
 * continent have one. From the logbook and the recorder; local only.
 *
 * Each stamp is drawn as border-control ones are: a double frame in one
 * ink, "ARRIVAL" with an aircraft, the date in red, an entry arrow with the
 * airport, and the country. Its shape (box or oval) and lean come from the
 * country code, so a stamp looks the same every time.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type PassportStamp } from '@xtour/core';
import { badgeHue } from './airline-view';
import { continentTally } from './passport-view';
import { ContinentKeys } from './TourFilters';
import { countryNamer } from './tour-list-view';

/** Spreads letters apart, so that codes with the same letters differ. */
const CodeWeight = 7;
/** Every third stamp or so is an oval; the rest are boxes. */
const OvalEvery = 3;
/** Stamps lean up to four degrees either way. */
const LeanChoices = 9;
const LeanMiddle = 4;

/** A small number of the code, the same every time: picks a stamp's shape and lean. */
function codeNumber(code: string): number {
  return [...code].reduce(
    (sum, letter, index) => sum + letter.charCodeAt(0) * (index + CodeWeight),
    0,
  );
}

const stampShape = (code: string): string => (codeNumber(code) % OvalEvery === 0 ? 'oval' : 'box');
const stampLean = (code: string): number => (codeNumber(code) % LeanChoices) - LeanMiddle;

function PlaneIcon() {
  // An airliner seen from the side, nose a little down: arriving, as on real stamps.
  return (
    <svg viewBox="0 0 32 16" width="2em" height="1em">
      <g fill="currentColor" transform="rotate(8 16 8)">
        <path d="M3 9.5C3 8.6 4 8 5.5 8H24c3.5 0 6 .9 6 1.8s-2.5 1.7-6 1.7H6c-1.8 0-3-.9-3-2Z" />
        <path d="M3.5 9 2 3h2.6L9 8.4Z" />
        <path d="M13 10.5h4.5L12 15.5H9.6Z" />
      </g>
    </svg>
  );
}

function EntryIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1.2em" height="1.2em">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14 4h5v16h-5M3 12h11M10 8l4 4-4 4"
      />
    </svg>
  );
}

export function Passport({ stamps }: { stamps: readonly PassportStamp[] }) {
  const { t, i18n } = useTranslation();
  if (stamps.length === 0) return null;
  const country = countryNamer(i18n.language);
  const day = (value: string) =>
    value === ''
      ? ''
      : new Date(`${value}T12:00:00Z`).toLocaleDateString(i18n.language, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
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
            className={`passport-stamp ${stampShape(stamp.country)}`}
            style={
              {
                '--stamp-hue': badgeHue(stamp.country),
                '--stamp-lean': `${stampLean(stamp.country)}deg`,
              } as React.CSSProperties
            }
            title={t(CommonKey.statisticsPassportCounts, {
              landings: stamp.landings,
              airports: stamp.airports,
            })}
          >
            <span className="passport-top">
              <span className="passport-code">{stamp.country}</span>
              <span className="passport-arrival">{t(CommonKey.statisticsPassportArrival)}</span>
              <span className="passport-icon" aria-hidden="true">
                <PlaneIcon />
              </span>
            </span>
            <span className="passport-date">{day(stamp.day)}</span>
            <span className="passport-bottom">
              <span className="passport-icon" aria-hidden="true">
                <EntryIcon />
              </span>
              <span className="passport-place">
                <span className="passport-country">{country(stamp.country)}</span>
                <span className="passport-airport">{stamp.airport}</span>
              </span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
