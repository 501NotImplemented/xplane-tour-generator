/**
 * Route Fidelity Score (plan, section 10, Phase 10) of a recorded flight
 * that flew a tour leg: the mark, each part with its numbers, and the
 * parts left out with the reason. The stretches far off the route go to
 * the map.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  CommonKey,
  FidelityLeftOut,
  FidelityLimit,
  FidelityPart,
  legReference,
  routeFidelity,
  type FidelityPartResult,
  type FlightRecord,
  type RouteFidelity,
  type TrackSegment,
} from '@xtour/core';
import { api } from './api-client';

const OneDecimal = 1;

const LeftOutKeys: Readonly<Record<FidelityLeftOut, CommonKey>> = {
  [FidelityLeftOut.noSpeedReference]: CommonKey.flightsFidelityNoSpeed,
  [FidelityLeftOut.noProcedureTracks]: CommonKey.flightsFidelityNoProcedureTracks,
  [FidelityLeftOut.noProcedures]: CommonKey.flightsFidelityNoProcedures,
  [FidelityLeftOut.noWaypoints]: CommonKey.flightsFidelityNoWaypoints,
  [FidelityLeftOut.noCruiseAltitude]: CommonKey.flightsFidelityNoCruise,
  [FidelityLeftOut.notAirborne]: CommonKey.flightsFidelityNotAirborne,
};

const PartKeys: Readonly<Record<FidelityPart, CommonKey>> = {
  [FidelityPart.lateral]: CommonKey.flightsFidelityPartLateral,
  [FidelityPart.waypoints]: CommonKey.flightsFidelityPartWaypoints,
  [FidelityPart.cruiseAltitude]: CommonKey.flightsFidelityPartCruise,
  [FidelityPart.airports]: CommonKey.flightsFidelityPartAirports,
  [FidelityPart.speed]: CommonKey.flightsFidelityPartSpeed,
  [FidelityPart.procedures]: CommonKey.flightsFidelityPartProcedures,
};

/** One part with a mark, as a line. */
export function fidelityPartText(part: FidelityPartResult, t: TFunction): string {
  const score = part.score ?? 0;
  switch (part.part) {
    case FidelityPart.lateral:
      return t(CommonKey.flightsFidelityLateral, {
        mean: (part.meanNm ?? 0).toFixed(OneDecimal),
        max: (part.maxNm ?? 0).toFixed(OneDecimal),
        score,
      });
    case FidelityPart.waypoints:
      return (
        t(CommonKey.flightsFidelityWaypoints, {
          radius: FidelityLimit.waypointPassNm,
          passed: part.passed ?? 0,
          total: part.total ?? 0,
          score,
        }) +
        ((part.missed ?? []).length > 0
          ? ` ${t(CommonKey.flightsFidelityMissed, { idents: (part.missed ?? []).join(', ') })}`
          : '')
      );
    case FidelityPart.cruiseAltitude:
      return t(CommonKey.flightsFidelityCruise, {
        flown: part.flownFeet ?? 0,
        planned: part.plannedFeet ?? 0,
        score,
      });
    case FidelityPart.airports:
      return t(CommonKey.flightsFidelityAirports, {
        departure: t(
          part.departure === true ? CommonKey.flightsFidelityRight : CommonKey.flightsFidelityWrong,
        ),
        arrival: t(
          part.arrival === true ? CommonKey.flightsFidelityRight : CommonKey.flightsFidelityWrong,
        ),
        score,
      });
    default:
      return `${t(PartKeys[part.part])}: ${score}`;
  }
}

/** A part left out, with why. */
export function fidelityLeftOutText(part: FidelityPartResult, t: TFunction): string {
  return part.leftOut === undefined
    ? t(PartKeys[part.part])
    : t(LeftOutKeys[part.leftOut], { part: t(PartKeys[part.part]) });
}

export interface FlightFidelityProps {
  readonly flight: FlightRecord;
  /** The stretches far off the route, for the map. */
  readonly onOffRoute: (segments: readonly TrackSegment[]) => void;
}

export function FlightFidelity({ flight, onOffRoute }: FlightFidelityProps) {
  const { t } = useTranslation();
  const [fidelity, setFidelity] = useState<RouteFidelity>();
  const validation = flight.validation;

  useEffect(() => {
    setFidelity(undefined);
    onOffRoute([]);
    if (validation === null) return undefined;
    let current = true;
    api.tour(validation.tourId).then(
      (tour) => {
        const reference = legReference(tour, validation.legIndex);
        if (!current || reference === undefined) return;
        const result = routeFidelity(flight, reference);
        setFidelity(result);
        onOffRoute(result.offRoute);
      },
      // The tour was deleted: no reference, no score.
      () => undefined,
    );
    return () => {
      current = false;
      onOffRoute([]);
    };
  }, [flight, validation, onOffRoute]);

  if (fidelity === undefined) return null;
  const marked = fidelity.parts.filter((part) => part.score !== null);
  const leftOut = fidelity.parts.filter((part) => part.score === null);
  return (
    <div className="flight-fidelity">
      <p>
        <strong>
          {fidelity.score === null
            ? t(CommonKey.flightsFidelityNone)
            : t(CommonKey.flightsFidelityTitle, { score: fidelity.score })}
        </strong>
      </p>
      <ul className="small">
        {marked.map((part) => (
          <li key={part.part}>{fidelityPartText(part, t)}</li>
        ))}
      </ul>
      {leftOut.length > 0 && (
        <p className="muted small">
          {t(CommonKey.flightsFidelityLeftOut, {
            parts: leftOut.map((part) => fidelityLeftOutText(part, t)).join('; '),
          })}
        </p>
      )}
      <p className="muted small">
        {t(CommonKey.flightsFidelityNote, { offRoute: FidelityLimit.offRouteNm })}
      </p>
    </div>
  );
}
