/**
 * Recorded flights (M7), newest first: when, which aircraft, from where to
 * where, and what the flight counted for. Opening one lists every rule its
 * leg was checked against, and draws its track on the map with the parts
 * that broke a rule in red.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CommonKey,
  RuleOutcome,
  type FlightRecord,
  type FlightSummary,
  type ReplayPoint,
  type TrackSegment,
} from '@xtour/core';
import { api } from './api-client';
import { FlightFidelity } from './FlightFidelity';
import { FlightReplay } from './FlightReplay';
import { flightLegText, flightText, ruleText } from './flight-view';

export interface FlightsCardProps {
  readonly lastFlightId: string | undefined;
  /** The flight opened in the list, to draw on the map; undefined when none is. */
  readonly onOpen: (flight: FlightRecord | undefined) => void;
  /** The opened flight's replay position, for the map. */
  readonly onReplay: (point: ReplayPoint | undefined) => void;
  /** The opened flight's stretches far off its route, for the map. */
  readonly onOffRoute: (segments: readonly TrackSegment[]) => void;
}

export function FlightsCard({ lastFlightId, onOpen, onReplay, onOffRoute }: FlightsCardProps) {
  const { t } = useTranslation();
  const [flights, setFlights] = useState<FlightSummary[]>();
  const [open, setOpenFlight] = useState<FlightRecord>();
  const setOpen = (flight: FlightRecord | undefined) => {
    setOpenFlight(flight);
    onOpen(flight);
  };
  const [error, setError] = useState<string>();

  useEffect(() => {
    api.flights().then(setFlights, (failure: unknown) => setError(String(failure)));
  }, [lastFlightId]);

  if (flights === undefined) return error === undefined ? null : <p className="error">{error}</p>;
  return (
    <section className="card flights">
      <h2>{t(CommonKey.logbookRecordedTitle)}</h2>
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
            {open?.id === flight.id && <FlightReplay flight={open} onPoint={onReplay} />}
            {open?.id === flight.id && <FlightFidelity flight={open} onOffRoute={onOffRoute} />}
            {open?.id === flight.id && open.validation !== null && (
              <ul className="rules">
                {open.validation.rules.map((rule) => (
                  <li
                    key={rule.rule}
                    className={rule.outcome === RuleOutcome.fail ? 'rule-failed' : undefined}
                  >
                    {ruleText(rule, t)}
                  </li>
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
