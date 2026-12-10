/**
 * The weather check of route candidates (plan, section 22.1, item 3,
 * slice 1): the TAFs of every candidate's airports, each leg's departure
 * and arrival checked against them, the counts on each candidate and the
 * leg ends worth a word when one is chosen. The check re-ranks; it never
 * removes a candidate.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  AircraftClasses,
  CommonKey,
  FlightRules,
  WeatherStatus,
  candidateWeather,
  weatherOrder,
  type AirportWeather,
  type CandidateWeather,
  type GeneratorResult,
  type Tour,
} from '@xtour/core';
import { api } from './api-client';

const StatusKeys: Readonly<Record<WeatherStatus, CommonKey | undefined>> = {
  [WeatherStatus.below]: CommonKey.weatherStatusBelow,
  [WeatherStatus.temporaryBelow]: CommonKey.weatherStatusTemporaryBelow,
  [WeatherStatus.marginal]: CommonKey.weatherStatusMarginal,
  [WeatherStatus.ok]: undefined,
  [WeatherStatus.noForecast]: CommonKey.weatherStatusNoForecast,
  [WeatherStatus.noTaf]: CommonKey.weatherStatusNoTaf,
};

/** A leg is checked at its departure and its arrival. */
const EndsPerLeg = 2;

/** Shown on a chosen candidate: worth a word, worst first. */
const Worded: readonly WeatherStatus[] = [
  WeatherStatus.below,
  WeatherStatus.temporaryBelow,
  WeatherStatus.marginal,
];

export interface WeatherCheck {
  /** Per candidate, in the result's order; undefined until checked. */
  readonly weather: readonly CandidateWeather[] | undefined;
  /** The candidates' indexes in the order to show them. */
  readonly order: readonly number[];
  readonly busy: boolean;
  readonly failed: boolean;
  readonly check: () => Promise<void>;
}

/** The check of one generator result; forgotten when the result changes. */
export function useWeatherCheck(result: GeneratorResult | undefined): WeatherCheck {
  const [weather, setWeather] = useState<CandidateWeather[]>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setWeather(undefined);
    setFailed(false);
  }, [result]);
  const count = result?.candidates.length ?? 0;
  const check = async (): Promise<void> => {
    if (result === undefined) return;
    setBusy(true);
    setFailed(false);
    try {
      const idents = [
        ...new Set(
          result.candidates.flatMap((candidate) => candidate.airports.map((a) => a.ident)),
        ),
      ];
      const tafs = await api.tafs(idents);
      const visualRules = AircraftClasses[result.request.aircraftClass].visualRules;
      setWeather(
        result.candidates.map((candidate) => candidateWeather(candidate.legs, tafs, visualRules)),
      );
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const order =
    weather === undefined
      ? Array.from({ length: count }, (_, index) => index)
      : weatherOrder(weather);
  return { weather, order, busy, failed, check };
}

/** The button, and what the check found overall. */
export function WeatherCheckBar({ check }: { check: WeatherCheck }) {
  const { t } = useTranslation();
  return (
    <div className="weather-check">
      <p>
        <button type="button" disabled={check.busy} onClick={() => void check.check()}>
          {t(check.busy ? CommonKey.weatherChecking : CommonKey.weatherCheck)}
        </button>
        {check.failed && <span className="error"> {t(CommonKey.weatherFailed)}</span>}
        {check.weather !== undefined && (
          <span className="muted"> {t(CommonKey.weatherRanked)}</span>
        )}
      </p>
      <p className="muted small">{t(CommonKey.weatherHint)}</p>
    </div>
  );
}

/** One candidate's counts. */
export function WeatherSummary({ weather }: { weather: CandidateWeather }) {
  const { t } = useTranslation();
  const ends = weather.legs.length * EndsPerLeg;
  if (weather.unknown === ends) return <p className="muted">{t(CommonKey.weatherNoneYet)}</p>;
  if (weather.below === 0 && weather.caution === 0) {
    return <p className="installed">{t(CommonKey.weatherClear)}</p>;
  }
  return (
    <p className={weather.below > 0 ? 'error' : 'warning-text'}>
      {t(CommonKey.weatherSummary, {
        below: weather.below,
        caution: weather.caution,
        unknown: weather.unknown,
      })}
    </p>
  );
}

/** The leg ends of a chosen candidate that are below or near the minima. */
export function WeatherLegs({ weather }: { weather: CandidateWeather }) {
  const { t } = useTranslation();
  const ends = weather.legs.flatMap((leg) => [
    { leg: leg.index, end: CommonKey.weatherDeparture, airport: leg.departure },
    { leg: leg.index, end: CommonKey.weatherArrival, airport: leg.arrival },
  ]);
  const worded = ends.filter(({ airport }) => Worded.includes(airport.status));
  if (worded.length === 0) return null;
  return (
    <ul className="weather-legs">
      {worded.map(({ leg, end, airport }) => (
        <li
          key={`${leg}-${end}`}
          className={airport.status === WeatherStatus.below ? 'error' : 'warning-text'}
        >
          {t(CommonKey.weatherLegEnd, {
            leg: leg + 1,
            end: t(end),
            ident: airport.ident,
            status: t(StatusKeys[airport.status] ?? CommonKey.weatherStatusBelow),
          })}
          {details(airport, t)}
        </li>
      ))}
    </ul>
  );
}

function details(airport: AirportWeather, t: TFunction): string {
  const parts: string[] = [];
  if (airport.visibilityKm !== null || airport.ceilingFeet !== null) {
    parts.push(
      t(CommonKey.weatherDetails, {
        visibility: airport.visibilityKm ?? '—',
        ceiling: airport.ceilingFeet ?? '—',
      }),
    );
  }
  if (airport.station !== null && airport.distanceNm !== null && airport.distanceNm > 0) {
    parts.push(
      t(CommonKey.weatherStation, { station: airport.station, distance: airport.distanceNm }),
    );
  }
  return parts.length === 0 ? '' : ` (${parts.join('; ')})`;
}

/**
 * A saved tour's weather: its legs at their planned times against the
 * TAFs, VFR or IFR minima by the tour's rules (else its aircraft's).
 * Asked for with a button; forgotten when the tour changes.
 */
export function TourWeather({ tour }: { tour: Tour }) {
  const { t } = useTranslation();
  const [weather, setWeather] = useState<CandidateWeather>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setWeather(undefined);
    setFailed(false);
  }, [tour]);
  if (tour.legs.length === 0) return null;
  const visualRules =
    tour.rules.flightRules === FlightRules.any
      ? tour.aircraft.profile.visualRules
      : tour.rules.flightRules === FlightRules.vfr;
  const check = async (): Promise<void> => {
    setBusy(true);
    setFailed(false);
    try {
      const idents = [...new Set(tour.legs.flatMap((leg) => [leg.from, leg.to]))];
      setWeather(candidateWeather(tour.legs, await api.tafs(idents), visualRules));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="weather-check">
      <p>
        <button type="button" disabled={busy} onClick={() => void check()}>
          {t(busy ? CommonKey.weatherChecking : CommonKey.weatherCheck)}
        </button>
        {failed && <span className="error"> {t(CommonKey.weatherFailed)}</span>}
      </p>
      {weather === undefined ? (
        <p className="muted small">{t(CommonKey.weatherTourHint)}</p>
      ) : (
        <>
          <WeatherSummary weather={weather} />
          <WeatherLegs weather={weather} />
        </>
      )}
    </div>
  );
}
