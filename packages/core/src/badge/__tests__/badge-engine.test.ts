import { describe, expect, it } from 'vitest';
import type { BadgeAirport, BadgeContext, BadgeItem } from '../badge-catalog';
import { pilotBadges } from '../badge-engine';
import type { FlightFacts } from '../flight-facts';

const airport = (extra: Partial<BadgeAirport> = {}): BadgeAirport => ({
  kind: 'land',
  elevationFeet: 1000,
  isoCountry: 'UA',
  isoRegion: 'UA-46',
  airportType: 'small_airport',
  longestRunwayMeters: 800,
  installedScenery: false,
  runways: [{ kind: 'land', surface: 'grass' }],
  ...extra,
});

const airports: Record<string, BadgeAirport> = {
  UKLL: airport({ runways: [{ kind: 'land', surface: 'asphalt' }], airportType: 'large_airport' }),
  GRAS: airport(),
  HIGH: airport({ elevationFeet: 6000, isoCountry: 'US', isoRegion: 'US-CO' }),
};
const context: BadgeContext = { airport: (ident) => airports[ident] };

let counter = 0;
function flight(extra: Partial<FlightFacts> = {}): BadgeItem {
  counter += 1;
  return {
    kind: 'flight',
    facts: {
      id: `f${counter}`,
      evidence: 'track',
      at: `2026-06-${String(counter).padStart(2, '0')}T10:00:00.000Z`,
      localDay: `2026-06-${String(counter).padStart(2, '0')}`,
      weekday: 1,
      from: 'UKLL',
      to: 'GRAS',
      landings: 1,
      touchdowns: 1,
      hours: 1,
      distanceNm: 50,
      aircraftIcao: 'C172',
      crashed: false,
      crashAfterTakeoffSeconds: null,
      lines: [],
      places: [],
      ...extra,
    },
  };
}

const state = (items: BadgeItem[], id: string) =>
  pilotBadges(items, context).find((b) => b.id === id);

describe('pilotBadges', () => {
  it('earns levels by the flight that reached each threshold', () => {
    const items = [1, 2, 3, 4, 5, 6].map(() => flight());
    const grass = state(items, 'grass-roots');
    expect(grass).toMatchObject({ level: 2, value: 6, next: 10, tier: 'bronze' });
    expect(grass?.earned.map((level) => level.flightId)).toEqual(['f1', 'f5']);
  });

  it('keeps logbook lines out of the badges that need a track', () => {
    const items = [flight({ evidence: 'logbook', id: null, aircraftIcao: null, localDay: null })];
    expect(state(items, 'grass-roots')?.level).toBe(1);
    expect(state(items, 'grass-roots')?.earned[0]?.evidence).toBe('logbook');
    expect(state(items, 'bug-smasher')?.level).toBe(0);
  });

  it('counts the aircraft class from the ICAO type', () => {
    expect(state([flight({ aircraftIcao: 'R22' })], 'whirlybird')?.level).toBe(1);
    expect(state([flight({ aircraftIcao: 'ZZZZ' })], 'bug-smasher')?.level).toBe(0);
  });

  it('collects countries and high airports', () => {
    const items = [flight(), flight({ to: 'HIGH' })];
    expect(state(items, 'passport')?.value).toBe(2);
    expect(state(items, 'thin-air')?.level).toBe(1);
    expect(state(items, 'big-iron')?.level).toBe(0);
  });

  it('counts finished tours and seasonal days', () => {
    const items: BadgeItem[] = [
      { kind: 'award', at: '2026-06-30T10:00:00.000Z' },
      flight({ localDay: '2026-12-25' }),
    ];
    expect(state(items, 'tour-collector')?.earned[0]?.evidence).toBe('award');
    expect(state(items, 'santa-sleigh')).toMatchObject({ level: 1, tier: 'gold' });
  });

  it('gives a $100 hamburger for out and back the same day', () => {
    const items = [
      flight({ from: 'UKLL', to: 'GRAS', localDay: '2026-07-01', at: '2026-07-01T08:00:00.000Z' }),
      flight({ from: 'GRAS', to: 'UKLL', localDay: '2026-07-01', at: '2026-07-01T12:00:00.000Z' }),
    ];
    expect(state(items, 'hamburger')?.level).toBe(1);
  });

  it('shows progress towards a whole set', () => {
    const homeland = state([flight()], 'homeland');
    expect(homeland).toMatchObject({ level: 0, value: 1, next: 25, certificate: true });
  });

  it('earns the hidden ones like any other', () => {
    const items = [flight({ places: ['area-51'] }), flight({ to: 'UKKM' })];
    expect(state(items, 'area-51')).toMatchObject({ hidden: true, level: 1 });
    expect(state(items, 'mriya')?.level).toBe(1);
  });
});
