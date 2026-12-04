/**
 * Recorded flights (M7), newest first: when, which aircraft, from where to
 * where, and what the flight counted for. Opening one lists every rule its
 * leg was checked against.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type FlightRecord, type FlightSummary } from '@xtour/core';
import { api } from './api-client';
import { flightLegText, flightText, ruleText } from './flight-view';

export function FlightsCard({ lastFlightId }: { lastFlightId: string | undefined }) {
  const { t } = useTranslation();
  const [flights, setFlights] = useState<FlightSummary[]>();
  const [open, setOpen] = useState<FlightRecord>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.flights().then(setFlights, (failure: unknown) => setError(String(failure)));
  }, [lastFlightId]);

  if (flights === undefined) return error === undefined ? null : <p className="error">{error}</p>;
  return (
    <section className="card flights">
      <h2>{t(CommonKey.flightsTitle)}</h2>
      {flights.length === 0 && <p className="muted">{t(CommonKey.flightsNone)}</p>}
      <ul className="flight-list">
        {flights.map((flight) => (
          <li key={flight.id}>
            <button
              type="button"
              className="link"
              onClick={() =>
                open?.id === flight.id
                  ? setOpen(undefined)
                  : void api
                      .flight(flight.id)
                      .then(setOpen, (failure: unknown) => setError(String(failure)))
              }
            >
              {flightText(flight, t)}
            </button>
            <div
              className={
                flight.validation === null ? 'muted' : `leg-result ${flight.validation.outcome}`
              }
            >
              {flightLegText(flight, t)}
            </div>
            {open?.id === flight.id && open.validation !== null && (
              <ul className="rules">
                {open.validation.rules.map((rule) => (
                  <li key={rule.rule}>{ruleText(rule, t)}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {error !== undefined && <p className="error">{error}</p>}
    </section>
  );
}
