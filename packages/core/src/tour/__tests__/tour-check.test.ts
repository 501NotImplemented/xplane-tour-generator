import { describe, expect, it } from 'vitest';
import { CheckCode, CheckSeverity, checkTour, type TourCheckOptions } from '../tour-check';
import { DiversionCredit, FlightRules, LegOrder } from '../tour.constants';
import type { LegRules, Tour, TourLeg, TourRules } from '../tour-types';

// A leg due north, 60 NM: A at 50°N, B at 51°N; flown in June daylight.
const A = { ident: 'AAAA', latitude: 50, longitude: 8 };
const B = { ident: 'BBBB', latitude: 51, longitude: 8 };

function leg(changes: Partial<TourLeg> = {}): TourLeg {
  return {
    from: A.ident,
    to: B.ident,
    distanceNm: 60,
    departAt: '2027-06-15T10:00:00.000Z',
    arriveAt: '2027-06-15T10:40:00.000Z',
    minutes: 40,
    alternates: [{ ident: 'ALT1' }],
    waypoints: [],
    rules: null,
    booklet: null,
    ...changes,
  } as unknown as TourLeg;
}

function tour(
  changes: Partial<Tour> = {},
  rules: Partial<TourRules> = {},
  legs: TourLeg[] = [leg()],
): Tour {
  return {
    name: 'Check tour',
    description: 'A short hop.',
    author: { name: 'Author', source: 'user' },
    aircraft: { profile: { legNm: { min: 20, max: 150 }, visualRules: true } },
    stops: [A, B],
    legs,
    rules: {
      legOrder: LegOrder.inOrder,
      fullStop: true,
      diversion: { allowed: true, credit: DiversionCredit.completed },
      teleportDetection: true,
      flightRules: FlightRules.any,
      validity: null,
      allowedAircraft: null,
      ...rules,
    },
    briefings: {
      en: { title: 'Check tour', text: 'Fly north.' },
      uk: { title: 'Перевірка', text: 'Летіть на північ.' },
    },
    ...changes,
  } as unknown as Tour;
}

const options: TourCheckOptions = {
  now: new Date('2027-01-01T00:00:00Z'),
  knows: () => true,
  languages: ['en', 'uk'],
};
const codes = (found: ReturnType<typeof checkTour>) => found.map((finding) => finding.code);

describe('the check before publishing', () => {
  it('finds nothing in a sound tour', () => {
    expect(checkTour(tour(), options)).toEqual([]);
  });

  it('names airports the database does not know', () => {
    const found = checkTour(tour(), { ...options, knows: (ident) => ident !== 'BBBB' });
    expect(found).toEqual([
      {
        code: CheckCode.unknownAirport,
        severity: CheckSeverity.problem,
        values: { airport: 'BBBB' },
      },
    ]);
  });

  it('measures legs against the aircraft and asks for alternates', () => {
    const found = checkTour(
      tour({}, {}, [
        leg({ distanceNm: 180, alternates: [] }),
        leg({
          distanceNm: 12,
          departAt: '2027-06-15T11:00:00.000Z',
          arriveAt: '2027-06-15T11:15:00.000Z',
        }),
      ]),
      options,
    );
    expect(found.map((finding) => [finding.code, finding.leg, finding.severity])).toEqual([
      [CheckCode.legTooLong, 0, CheckSeverity.problem],
      [CheckCode.noAlternates, 0, CheckSeverity.note],
      [CheckCode.legTooShort, 1, CheckSeverity.note],
    ]);
  });

  it('wants VFR legs in daylight, but not IFR ones', () => {
    const night = leg({
      departAt: '2027-01-15T19:00:00.000Z',
      arriveAt: '2027-01-15T19:40:00.000Z',
    });
    expect(codes(checkTour(tour({}, {}, [night]), options))).toEqual([
      CheckCode.departsInDark,
      CheckCode.arrivesInDark,
    ]);
    expect(checkTour(tour({}, { flightRules: FlightRules.ifr }, [night]), options)).toEqual([]);
  });

  it('checks leg rules against the plan', () => {
    const rules: LegRules = {
      departureWindow: { from: '06:00', to: '08:00' },
      timeLimitMinutes: 30,
      altitudeBand: { minFeet: 5000, maxFeet: 3000 },
    };
    expect(codes(checkTour(tour({}, {}, [leg({ rules })]), options))).toEqual([
      CheckCode.outsideDepartureWindow,
      CheckCode.timeLimitTooShort,
      CheckCode.altitudeBandInverted,
    ]);
  });

  it('names a touch and go at an airport the database does not know', () => {
    const waypoints = [
      {
        ident: 'GONE',
        name: null,
        latitude: 50.5,
        longitude: 8,
        radiusNm: null,
        action: 'touch-and-go' as const,
      },
      // A waypoint to pass need not be an airport.
      { ident: 'POINT', name: null, latitude: 50.4, longitude: 8, radiusNm: 2 },
    ];
    const found = checkTour(tour({}, {}, [leg({ waypoints })]), {
      ...options,
      knows: (ident) => ident !== 'GONE' && ident !== 'POINT',
    });
    expect(found.filter((finding) => finding.code === CheckCode.unknownAirport)).toEqual([
      expect.objectContaining({ values: { airport: 'GONE' } }),
    ]);
  });

  it('names an airport a briefing refers to that the database does not know', () => {
    const found = checkTour(
      tour(
        {
          briefings: {
            en: { title: 'Check tour', text: 'Land at {{aaaa runways}}, then {{GONE}}.' },
            uk: { title: 'Перевірка', text: 'Летіть на північ.' },
          },
        },
        {},
        [leg({ booklet: { en: 'Watch {{LOST frequencies}}.' } })],
      ),
      { ...options, knows: (ident) => ident !== 'GONE' && ident !== 'LOST' },
    );
    expect(
      found
        .filter((finding) => finding.code === CheckCode.unknownAirport)
        .map((finding) => finding.values?.airport),
    ).toEqual(['GONE', 'LOST']);
  });

  it('notes a waypoint far off the course', () => {
    const waypoints = [
      { ident: 'NEAR', name: null, latitude: 50.5, longitude: 8.05, radiusNm: 2 },
      { ident: 'FAR', name: null, latitude: 50.5, longitude: 9, radiusNm: 2 },
    ];
    const found = checkTour(tour({}, {}, [leg({ waypoints })]), options);
    expect(found.map((finding) => finding.values?.waypoint)).toEqual(['FAR']);
  });

  it('checks the order of legs and the tour dates', () => {
    const second = leg({
      departAt: '2027-06-15T10:30:00.000Z',
      arriveAt: '2027-06-15T11:10:00.000Z',
    });
    expect(codes(checkTour(tour({}, {}, [leg(), second]), options))).toEqual([
      CheckCode.legsOverlap,
    ]);
    expect(
      codes(checkTour(tour({}, { validity: { from: '2027-07-01', to: '2027-06-01' } }), options)),
    ).toEqual([CheckCode.validityInverted]);
    expect(
      codes(checkTour(tour({}, { validity: { from: '2026-01-01', to: '2026-12-31' } }), options)),
    ).toEqual([CheckCode.validityEnded, CheckCode.plannedOutsideValidity]);
  });

  it('asks for the author, a briefing and every language', () => {
    expect(
      codes(checkTour(tour({ author: { name: ' ', source: 'user' } } as Partial<Tour>), options)),
    ).toEqual([CheckCode.noAuthor]);
    expect(
      checkTour(tour({ briefings: { en: { title: 'T', text: 'Text' } } }), options).map(
        (finding) => [finding.code, finding.values?.language],
      ),
    ).toEqual([[CheckCode.missingTranslation, 'uk']]);
    expect(codes(checkTour(tour({ briefings: {}, description: '' }), options))).toEqual([
      CheckCode.noBriefing,
    ]);
  });

  it('wants a tour made by a series reviewed before it is shared', () => {
    const codes = (changes: Partial<Tour>) =>
      checkTour(tour(changes), options).map((finding) => finding.code);
    expect(codes({ reviewed: false })).toContain(CheckCode.notReviewed);
    expect(codes({ reviewed: true })).not.toContain(CheckCode.notReviewed);
    expect(codes({})).not.toContain(CheckCode.notReviewed);
  });

  it('wants border legs to clear customs at airports of entry', () => {
    const across = (from: string, fromCountry: string, to: string, toCountry: string) =>
      tour(
        {
          stops: [
            { ...A, ident: from, isoCountry: fromCountry },
            { ...B, ident: to, isoCountry: toCountry },
          ],
        } as unknown as Partial<Tour>,
        { customs: true },
        [leg({ from, to })],
      );
    expect(checkTour(across('EPRZ', 'PL', 'UKLL', 'UA'), options)).toEqual([]);
    expect(checkTour(across('PL-0001', 'PL', 'UKLL', 'UA'), options)).toEqual([
      {
        code: CheckCode.customsMissing,
        severity: CheckSeverity.problem,
        leg: 0,
        values: { airport: 'PL-0001' },
      },
    ]);
    expect(codes(checkTour(across('UKLL', 'UA', 'LZ-0001', 'XK'), options))).toEqual([
      CheckCode.customsNotCovered,
    ]);
  });
});
