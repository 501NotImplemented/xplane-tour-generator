/**
 * Weather-aware planning (plan, section 22.1, item 3, slice 1): a route
 * candidate's legs checked against the airports' TAFs. Only within a TAF's
 * validity; beyond it a leg has "no forecast yet", never a guess from
 * climate. The check warns and re-ranks; it never removes a route or moves
 * its times.
 *
 * Simplification: FM and BECMG groups replace the prevailing conditions
 * over the period the source gives them (a BECMG change as if sudden);
 * TEMPO and PROB groups only add a temporary worse spell.
 */

/** One group of a TAF, as the source decodes it. */
export interface TafPeriod {
  /** ISO 8601 UTC. */
  readonly from: string;
  readonly to: string;
  /** Prevailing (the main forecast, FM, BECMG) or a temporary spell (TEMPO, PROB). */
  readonly temporary: boolean;
  readonly probability: number | null;
  /** Null: not given (a temporary group: unchanged; prevailing: unknown). */
  readonly visibilityKm: number | null;
  /** Lowest broken or overcast layer, or the vertical visibility; null: none given. */
  readonly ceilingFeet: number | null;
  readonly weather: string | null;
}

export interface TafReport {
  /** The forecasting station: the airport itself, or the nearest one. */
  readonly station: string;
  /** 0 when the airport has a TAF of its own. */
  readonly distanceNm: number;
  readonly raw: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly periods: readonly TafPeriod[];
}

/** Each asked airport's TAF, null when no station near it issues one. */
export type TafReports = Readonly<Record<string, TafReport | null>>;

/** Minima the check uses: VFR (SERA's 5 km) and an IFR approach's (CAT I). */
export const WeatherMinima = {
  visual: { visibilityKm: 5, ceilingFeet: 1000 },
  /** Marginal VFR: flyable, but worth a look. */
  visualMarginal: { visibilityKm: 8, ceilingFeet: 3000 },
  instrument: { visibilityKm: 0.8, ceilingFeet: 200 },
} as const;

/** Worst first. */
export const WeatherStatus = {
  below: 'below',
  temporaryBelow: 'temporary-below',
  marginal: 'marginal',
  ok: 'ok',
  noForecast: 'no-forecast',
  noTaf: 'no-taf',
} as const;
export type WeatherStatus = (typeof WeatherStatus)[keyof typeof WeatherStatus];

const Severity: Readonly<Record<WeatherStatus, number>> = {
  [WeatherStatus.below]: 5,
  [WeatherStatus.temporaryBelow]: 4,
  [WeatherStatus.marginal]: 3,
  [WeatherStatus.ok]: 2,
  [WeatherStatus.noForecast]: 1,
  [WeatherStatus.noTaf]: 0,
};

export interface AirportWeather {
  readonly ident: string;
  readonly status: WeatherStatus;
  /** The forecasting station and how far it is; null without a TAF. */
  readonly station: string | null;
  readonly distanceNm: number | null;
  /** The worst forecast visibility and ceiling around the time; null when none. */
  readonly visibilityKm: number | null;
  readonly ceilingFeet: number | null;
}

export interface LegWeather {
  /** From 0. */
  readonly index: number;
  readonly departure: AirportWeather;
  readonly arrival: AirportWeather;
}

export interface CandidateWeather {
  readonly legs: readonly LegWeather[];
  /** Airports (leg ends) whose prevailing forecast is below the minima. */
  readonly below: number;
  /** Temporary spells below the minima, or marginal VFR. */
  readonly caution: number;
  /** Leg ends with no forecast yet (beyond the TAF) or no TAF at all. */
  readonly unknown: number;
}

interface LegTimes {
  readonly from: string;
  readonly to: string;
  readonly departAt: string;
  readonly arriveAt: string;
}

const MillisecondsPerMinute = 60_000;
/** The check looks this long before and after the departure and the arrival. */
const SampleMinutes = 30;
const SampleOffsets = [-SampleMinutes, 0, SampleMinutes];

const lower = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.min(a, b);

function belowMinima(
  visibilityKm: number | null,
  ceilingFeet: number | null,
  minima: { readonly visibilityKm: number; readonly ceilingFeet: number },
): boolean {
  return (
    (visibilityKm !== null && visibilityKm < minima.visibilityKm) ||
    (ceilingFeet !== null && ceilingFeet < minima.ceilingFeet)
  );
}

interface Sample {
  readonly status: WeatherStatus;
  readonly visibilityKm: number | null;
  readonly ceilingFeet: number | null;
}

/** The forecast at one moment: the prevailing group and any temporary spell. */
export function tafAt(taf: TafReport, at: Date, visualRules: boolean): Sample {
  const time = at.getTime();
  if (time < Date.parse(taf.validFrom) || time >= Date.parse(taf.validTo)) {
    return { status: WeatherStatus.noForecast, visibilityKm: null, ceilingFeet: null };
  }
  const covering = taf.periods.filter(
    (period) => Date.parse(period.from) <= time && time < Date.parse(period.to),
  );
  // The latest prevailing group that has started holds; the main forecast is first.
  const prevailing = covering.filter((period) => !period.temporary).at(-1);
  const visibility = prevailing?.visibilityKm ?? null;
  const ceiling = prevailing?.ceilingFeet ?? null;
  const minima = visualRules ? WeatherMinima.visual : WeatherMinima.instrument;
  if (belowMinima(visibility, ceiling, minima)) {
    return { status: WeatherStatus.below, visibilityKm: visibility, ceilingFeet: ceiling };
  }
  const spells = covering.filter((period) => period.temporary);
  const spellVisibility = spells.reduce<number | null>(
    (worst, period) => lower(worst, period.visibilityKm),
    null,
  );
  const spellCeiling = spells.reduce<number | null>(
    (worst, period) => lower(worst, period.ceilingFeet),
    null,
  );
  const worstVisibility = lower(visibility, spellVisibility);
  const worstCeiling = lower(ceiling, spellCeiling);
  if (belowMinima(spellVisibility, spellCeiling, minima)) {
    return {
      status: WeatherStatus.temporaryBelow,
      visibilityKm: worstVisibility,
      ceilingFeet: worstCeiling,
    };
  }
  const marginal =
    visualRules && belowMinima(worstVisibility, worstCeiling, WeatherMinima.visualMarginal);
  return {
    status: marginal ? WeatherStatus.marginal : WeatherStatus.ok,
    visibilityKm: worstVisibility,
    ceilingFeet: worstCeiling,
  };
}

/** An airport's weather around a time: the worst of a few moments. */
export function airportWeather(
  ident: string,
  taf: TafReport | null | undefined,
  at: string,
  visualRules: boolean,
): AirportWeather {
  if (taf === null || taf === undefined) {
    return {
      ident,
      status: WeatherStatus.noTaf,
      station: null,
      distanceNm: null,
      visibilityKm: null,
      ceilingFeet: null,
    };
  }
  const time = Date.parse(at);
  let worst: Sample | undefined;
  for (const offset of SampleOffsets) {
    const sample = tafAt(taf, new Date(time + offset * MillisecondsPerMinute), visualRules);
    if (worst === undefined || Severity[sample.status] > Severity[worst.status]) worst = sample;
  }
  const result = worst ?? {
    status: WeatherStatus.noForecast,
    visibilityKm: null,
    ceilingFeet: null,
  };
  return { ident, station: taf.station, distanceNm: taf.distanceNm, ...result };
}

/** Each leg's departure at its time and arrival at its time, and the counts. */
export function candidateWeather(
  legs: readonly LegTimes[],
  tafs: TafReports,
  visualRules: boolean,
): CandidateWeather {
  const checked = legs.map((leg, index) => ({
    index,
    departure: airportWeather(leg.from, tafs[leg.from], leg.departAt, visualRules),
    arrival: airportWeather(leg.to, tafs[leg.to], leg.arriveAt, visualRules),
  }));
  const ends = checked.flatMap((leg) => [leg.departure, leg.arrival]);
  const count = (statuses: readonly WeatherStatus[]) =>
    ends.filter((end) => statuses.includes(end.status)).length;
  return {
    legs: checked,
    below: count([WeatherStatus.below]),
    caution: count([WeatherStatus.temporaryBelow, WeatherStatus.marginal]),
    unknown: count([WeatherStatus.noForecast, WeatherStatus.noTaf]),
  };
}

/**
 * The candidates' order with the weather: fewer ends below the minima first,
 * then fewer cautions; otherwise the score's order stays.
 */
export function weatherOrder(weather: readonly CandidateWeather[]): number[] {
  return weather
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        a.entry.below - b.entry.below || a.entry.caution - b.entry.caution || a.index - b.index,
    )
    .map(({ index }) => index);
}
