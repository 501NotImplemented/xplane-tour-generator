/**
 * The generator card's form (M3, slice 1) and the words for what comes back:
 * kept apart from the component so they can be tested without a page.
 */
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  GeneratorLimit,
  GeneratorProblem,
  RouteTopology,
  WarningCode,
  type GeneratorRequest,
  type RouteCandidate,
  type RouteWarning,
} from '@xtour/core';

export interface GeneratorForm {
  readonly topology: RouteTopology;
  readonly departure: string;
  readonly destination: string;
  readonly stops: number;
  readonly aircraftClass: AircraftClassId;
  /** Empty: the server draws a new seed. Digits: that seed. Text: a seed made from it. */
  readonly seed: string;
  readonly avoidHubs: boolean;
  readonly allowClosed: boolean;
  /** Stops and alternates only in the departure's country. */
  readonly sameCountry: boolean;
}

export const DefaultGeneratorForm: GeneratorForm = {
  topology: RouteTopology.radialLoop,
  departure: '',
  destination: '',
  stops: GeneratorLimit.defaultStops,
  aircraftClass: AircraftClassId.lightPiston,
  seed: '',
  avoidHubs: AircraftClasses[AircraftClassId.lightPiston].avoidHubs,
  allowClosed: false,
  sameCountry: false,
};

export type GeneratorRequestBody = Omit<GeneratorRequest, 'seed'> & {
  readonly seed?: number | string;
};

/** A new aircraft class brings its own default for avoiding hubs. */
export function withAircraftClass(
  form: GeneratorForm,
  aircraftClass: AircraftClassId,
): GeneratorForm {
  return { ...form, aircraftClass, avoidHubs: AircraftClasses[aircraftClass].avoidHubs };
}

/** The request for the server; `departureCountry` is needed only for `sameCountry`. */
export function toRequestBody(
  form: GeneratorForm,
  departureCountry: string | null | undefined,
): GeneratorRequestBody {
  const seed = form.seed.trim();
  const destination = form.destination.trim().toUpperCase();
  return {
    topology: form.topology,
    departure: form.departure.trim().toUpperCase(),
    ...(form.topology === RouteTopology.pointToPoint && destination !== '' ? { destination } : {}),
    stops: form.stops,
    aircraftClass: form.aircraftClass,
    avoidHubs: form.avoidHubs,
    allowClosed: form.allowClosed,
    ...(form.sameCountry && departureCountry ? { countries: [departureCountry] } : {}),
    ...(seed === '' ? {} : { seed: /^\d+$/.test(seed) ? Number(seed) : seed }),
  };
}

/** "EDFE → EDFM → EDGS → EDFE" */
export function routeText(candidate: RouteCandidate): string {
  return candidate.airports.map((airport) => airport.ident).join(' → ');
}

export function warningText(warning: RouteWarning, t: TFunction): string {
  switch (warning.code) {
    case WarningCode.noAlternate:
      return t(CommonKey.generatorWarningNoAlternate, {
        leg: (warning.leg ?? 0) + 1,
        radius: warning.radiusNm,
      });
    case WarningCode.hubUsed:
      return t(CommonKey.generatorWarningHubUsed, { ident: warning.ident });
    case WarningCode.closedAirport:
      return t(CommonKey.generatorWarningClosed, { ident: warning.ident });
  }
}

const ProblemKeys: Readonly<Record<GeneratorProblem, CommonKey>> = {
  [GeneratorProblem.unknownDeparture]: CommonKey.generatorProblemUnknownDeparture,
  [GeneratorProblem.unknownDestination]: CommonKey.generatorProblemUnknownDestination,
  [GeneratorProblem.noDestination]: CommonKey.generatorProblemNoDestination,
  [GeneratorProblem.departureUnsuitable]: CommonKey.generatorProblemDepartureUnsuitable,
  [GeneratorProblem.noRoute]: CommonKey.generatorProblemNoRoute,
};

export function problemKey(problem: GeneratorProblem): CommonKey {
  return ProblemKeys[problem];
}

export const AircraftClassKeys: Readonly<Record<AircraftClassId, CommonKey>> = {
  [AircraftClassId.stol]: CommonKey.generatorClassStol,
  [AircraftClassId.lightPiston]: CommonKey.generatorClassLightPiston,
  [AircraftClassId.turboprop]: CommonKey.generatorClassTurboprop,
  [AircraftClassId.regionalTurboprop]: CommonKey.generatorClassRegionalTurboprop,
  [AircraftClassId.jet]: CommonKey.generatorClassJet,
};
