/** The latest weather report for an airport, or for the station nearest to it. */
export interface MetarReport {
  /** The reporting station: the airport itself, or the nearest one. */
  readonly station: string;
  readonly stationName: string | null;
  /** 0 when the airport reports itself. */
  readonly distanceNm: number;
  /** The report as sent, e.g. "METAR EPWA 042330Z 29008KT 3300 BR OVC002 01/01 Q1036". */
  readonly raw: string;
  readonly observedAt: string;
  /** VFR, MVFR, IFR or LIFR, as the source works it out; null when unknown. */
  readonly flightCategory: string | null;
}

/** Each asked airport's report, null when no station near it reports. */
export type MetarReports = Readonly<Record<string, MetarReport | null>>;
