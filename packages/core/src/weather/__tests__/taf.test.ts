import { describe, expect, it } from 'vitest';
import {
  airportWeather,
  candidateWeather,
  tafAt,
  weatherOrder,
  WeatherStatus,
  type CandidateWeather,
  type TafPeriod,
  type TafReport,
} from '../taf';

const period = (from: string, to: string, values: Partial<TafPeriod> = {}): TafPeriod => ({
  from: `2027-06-15T${from}:00Z`,
  to: `2027-06-15T${to}:00Z`,
  temporary: false,
  probability: null,
  visibilityKm: null,
  ceilingFeet: null,
  weather: null,
  ...values,
});

// Like "TAF EDDF 150500Z 1506/1518 9999 BKN040 TEMPO 1509/1511 3000 BR BKN008
// FM151400 6000 OVC020".
const taf: TafReport = {
  station: 'EDDF',
  distanceNm: 0,
  raw: 'TAF EDDF …',
  validFrom: '2027-06-15T06:00:00Z',
  validTo: '2027-06-15T18:00:00Z',
  periods: [
    period('06:00', '18:00', { visibilityKm: 10, ceilingFeet: 4000 }),
    period('09:00', '11:00', { temporary: true, visibilityKm: 3, ceilingFeet: 800 }),
    period('14:00', '18:00', { visibilityKm: 6, ceilingFeet: 2000 }),
  ],
};
const at = (time: string) => new Date(`2027-06-15T${time}:00Z`);

describe('the forecast at a moment', () => {
  it('is fine under the main forecast', () => {
    expect(tafAt(taf, at('07:00'), true)).toEqual({
      status: WeatherStatus.ok,
      visibilityKm: 10,
      ceilingFeet: 4000,
    });
  });

  it('warns of a temporary spell below the VFR minima, not of a prevailing one', () => {
    expect(tafAt(taf, at('10:00'), true)).toMatchObject({
      status: WeatherStatus.temporaryBelow,
      visibilityKm: 3,
      ceilingFeet: 800,
    });
  });

  it('takes the latest prevailing group: marginal VFR after FM14', () => {
    expect(tafAt(taf, at('15:00'), true).status).toBe(WeatherStatus.marginal);
  });

  it('holds an IFR flight to an approach minimum instead', () => {
    expect(tafAt(taf, at('10:00'), false).status).toBe(WeatherStatus.ok);
    expect(tafAt(taf, at('15:00'), false).status).toBe(WeatherStatus.ok);
  });

  it('says nothing beyond the TAF', () => {
    expect(tafAt(taf, at('19:00'), true).status).toBe(WeatherStatus.noForecast);
  });

  it('finds a prevailing forecast below the minima', () => {
    const fog = { ...taf, periods: [period('06:00', '18:00', { visibilityKm: 0.5 })] };
    expect(tafAt(fog, at('07:00'), true).status).toBe(WeatherStatus.below);
  });
});

describe('an airport around a time', () => {
  it('takes the worst half an hour either side', () => {
    expect(airportWeather('EDDF', taf, '2027-06-15T08:45:00Z', true).status).toBe(
      WeatherStatus.temporaryBelow,
    );
  });

  it('knows when there is no TAF', () => {
    expect(airportWeather('EDFE', null, '2027-06-15T08:45:00Z', true)).toMatchObject({
      status: WeatherStatus.noTaf,
      station: null,
    });
  });
});

describe('a candidate', () => {
  it('counts the leg ends below, worth a look, and unknown', () => {
    const weather = candidateWeather(
      [
        {
          from: 'EDDF',
          to: 'EDFE',
          departAt: '2027-06-15T07:00:00Z',
          arriveAt: '2027-06-15T07:40:00Z',
        },
        {
          from: 'EDFE',
          to: 'EDDF',
          departAt: '2027-06-15T09:30:00Z',
          arriveAt: '2027-06-15T10:10:00Z',
        },
      ],
      { EDDF: taf, EDFE: null },
      true,
    );
    expect(weather.legs[1]?.arrival.status).toBe(WeatherStatus.temporaryBelow);
    expect(weather).toMatchObject({ below: 0, caution: 1, unknown: 2 });
  });

  it('ranks fewer warnings first and keeps the score order otherwise', () => {
    const entry = (below: number, caution: number): CandidateWeather => ({
      legs: [],
      below,
      caution,
      unknown: 0,
    });
    expect(weatherOrder([entry(1, 0), entry(0, 2), entry(0, 0), entry(0, 2)])).toEqual([
      2, 1, 3, 0,
    ]);
  });
});
