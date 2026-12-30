/**
 * X-Plane's navdata as the API sees it (plan, section 22): the server
 * reads it from the installation; tests give a small made-up world.
 */
import {
  AircraftClasses,
  ifrCruiseFeet,
  metarWind,
  planIfrRoute,
  runwaysIntoWind,
  type MetarReports,
  type MetarReport,
  type AirportProcedures,
  type GeneratorAirport,
  type NavDatabase,
  type Tour,
  type TourLeg,
  type TourStop,
} from '@xtour/core';

export interface NavdataSource {
  /** Navaids, fixes and airways; undefined when X-Plane's navdata is not found. */
  database(): Promise<NavDatabase | undefined>;
  /** One airport's CIFP procedures; null when it has none. */
  procedures(ident: string): Promise<AirportProcedures | null>;
  /**
   * Airports with an instrument approach, once known (the index is built
   * in the background); undefined until then or without navdata.
   */
  approachAirports(): ReadonlySet<string> | undefined;
  /** The codes X-Plane's FMS knows airports by; undefined without navdata. */
  loadAirportCodes(): Promise<ReadonlySet<string> | undefined>;
}

/**
 * The tour with an IFR route on every leg (or on the legs given), the
 * cruise level from the aircraft class, the leg and the airports.
 */
export async function withIfrRoutes(
  tour: Tour,
  navdata: NavdataSource,
  legs?: readonly number[],
  metars?: MetarReports,
): Promise<Tour | undefined> {
  const db = await navdata.database();
  if (db === undefined) return undefined;
  const wanted = legs === undefined ? undefined : new Set(legs);
  const routed: TourLeg[] = [];
  for (const [index, leg] of tour.legs.entries()) {
    if (wanted !== undefined && !wanted.has(index)) {
      routed.push(leg);
      continue;
    }
    const from = tour.stops[index] as TourStop;
    const to = tour.stops[index + 1] as TourStop;
    const cruiseFeet = ifrCruiseFeet(tour.aircraft.classId, leg.distanceNm, leg.courseMagnetic, [
      from.elevationFeet,
      to.elevationFeet,
    ]);
    const fromProcedures = await navdata.procedures(from.ident);
    const toProcedures = await navdata.procedures(to.ident);
    const departure = windRunways(fromProcedures, metars?.[from.ident]);
    const arrival = windRunways(toProcedures, metars?.[to.ident]);
    const route = planIfrRoute(db, {
      from: { ...from, procedures: fromProcedures },
      to: { ...to, procedures: toProcedures },
      cruiseFeet,
      ...(departure === undefined ? {} : { departureRunways: departure.runways }),
      ...(arrival === undefined ? {} : { arrivalRunways: arrival.runways }),
    });
    routed.push({
      ...leg,
      ifr:
        metars === undefined
          ? route
          : {
              ...route,
              wind: { departure: departure?.report ?? null, arrival: arrival?.report ?? null },
            },
    });
  }
  return { ...tour, legs: routed };
}

/**
 * The runways a METAR's wind favours at an airport, and the report's
 * station, time and wind ("EPWA 101230Z 29008KT"); undefined without a
 * report or a wind.
 */
function windRunways(
  procedures: AirportProcedures | null,
  report: MetarReport | null | undefined,
): { runways: string[]; report: string } | undefined {
  if (report === null || report === undefined || procedures === null) return undefined;
  const wind = metarWind(report.raw);
  if (wind === undefined) return undefined;
  const time = /\b\d{6}Z\b/.exec(report.raw)?.[0];
  return {
    runways: runwaysIntoWind(procedures.runways, wind),
    report: [report.station, time, wind.text].filter((part) => part !== undefined).join(' '),
  };
}

/** The tour without IFR routes. */
export function withoutIfrRoutes(tour: Tour): Tour {
  return {
    ...tour,
    legs: tour.legs.map(
      (leg) => Object.fromEntries(Object.entries(leg).filter(([key]) => key !== 'ifr')) as TourLeg,
    ),
  };
}

/**
 * IFR classes stop only at airports with an instrument approach (section
 * 22, "IFR tours") once the approach index is known; the departure the
 * pilot chose stays even without one.
 */
export function instrumentPool(
  pool: readonly GeneratorAirport[],
  classId: keyof typeof AircraftClasses,
  approaches: ReadonlySet<string> | undefined,
  keep: readonly (string | undefined)[],
): readonly GeneratorAirport[] {
  if (AircraftClasses[classId].visualRules || approaches === undefined) return pool;
  const kept = new Set(keep.filter((ident): ident is string => ident !== undefined));
  return pool.filter((airport) => approaches.has(airport.ident) || kept.has(airport.ident));
}
