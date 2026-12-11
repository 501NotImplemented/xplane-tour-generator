import { describe, expect, it } from 'vitest';
import type { BadgeAirport, BadgeContext, BadgeItem } from '../badge-catalog';
import { badgesOfFlight, pilotBadges } from '../badge-engine';
import type { FlightFacts } from '../flight-facts';

const airport = (extra: Partial<BadgeAirport> = {}): BadgeAirport => ({
  latitude: 49.8,
  longitude: 24,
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

  const landing = (extra = {}) => ({
    sinkRateFpm: 40,
    crosswindKnots: 5,
    night: false,
    visibilitySm: 10,
    precipitation: 0,
    bounces: 0,
    gearUp: false,
    ...extra,
  });

  it('counts greasers, a hat trick, and the strongest crosswind', () => {
    const items = [
      flight({ landingDetails: [landing(), landing({ crosswindKnots: 21 })] }),
      flight({ landingDetails: [landing({ night: true })] }),
      flight({ landingDetails: [landing({ sinkRateFpm: 300, crosswindKnots: 30, bounces: 1 })] }),
    ];
    expect(state(items, 'greaser')?.value).toBe(3);
    expect(state(items, 'hat-trick')?.level).toBe(1);
    // The bounced 30 kt one does not count.
    expect(state(items, 'crosswind-cowboy')).toMatchObject({ level: 2, value: 21, next: 25 });
    expect(state(items, 'night-owl')?.level).toBe(1);
  });

  it('breaks the hat trick on a hard landing', () => {
    const items = [
      flight({ landingDetails: [landing(), landing()] }),
      flight({ landingDetails: [landing({ sinkRateFpm: 250 }), landing()] }),
    ];
    expect(state(items, 'hat-trick')).toMatchObject({ level: 0, value: 2 });
  });

  it('gives emergency badges only for a failure in the air that ended in a stop', () => {
    const engineOut = flight({
      failedInAir: ['engine'],
      enginesFailed: 1,
      engines: 2,
      fullStop: true,
    });
    expect(state([engineOut], 'engine-out')?.level).toBe(1);
    expect(state([engineOut], 'dead-stick')?.level).toBe(0);
    const glider = flight({
      failedInAir: ['engine'],
      enginesFailed: 1,
      engines: 1,
      fullStop: true,
      offField: true,
    });
    expect(state([glider], 'dead-stick')?.level).toBe(1);
    expect(state([glider], 'off-field-hero')?.level).toBe(1);
    expect(state([glider], 'miracle-on-the-hudson')?.level).toBe(0);
    const crashed = flight({ failedInAir: ['engine-fire'], fullStop: false, crashed: true });
    expect(state([crashed], 'fire-in-the-hole')?.level).toBe(0);
    const murphy = flight({
      failedInAir: ['electrical', 'hydraulics', 'instruments'],
      fullStop: true,
    });
    expect(state([murphy], 'murphys-law')?.level).toBe(1);
    expect(state([murphy], 'lights-out')?.level).toBe(1);
  });

  it('finds a gear-up landing, a kangaroo and a crater', () => {
    const items = [
      flight({
        fullStop: true,
        landingDetails: [landing({ gearUp: true, sinkRateFpm: 700, bounces: 2 })],
      }),
    ];
    expect(state(items, 'gear-up-ego-down')?.level).toBe(1);
    expect(state(items, 'kangaroo')?.level).toBe(1);
    expect(state(items, 'crater-maker')?.level).toBe(1);
  });

  it('collects capitals and islands', () => {
    const islandContext: BadgeContext = {
      airport: (ident) =>
        ident === 'UKBB' ? airport({ latitude: 50.345, longitude: 30.8947 }) : airports[ident],
      island: (ident) => (ident === 'GRAS' ? 7 : undefined),
    };
    const states = pilotBadges([flight({ to: 'UKBB' }), flight(), flight()], islandContext);
    expect(states.find((b) => b.id === 'capital-gains')?.value).toBe(1);
    expect(states.find((b) => b.id === 'island-hopper')?.value).toBe(1);
  });

  it('lists the badge levels one flight reached', () => {
    const items = [flight(), flight()];
    const [first, second] = items.map((item) => (item.kind === 'flight' ? item.facts.id : ''));
    const states = pilotBadges(items, context);
    // The first flight reaches level 1 of many badges; the second, nothing new.
    expect(badgesOfFlight(states, second ?? '')).toEqual([]);
    const reached = badgesOfFlight(states, first ?? '');
    expect(reached.length).toBeGreaterThan(0);
    for (const badge of reached) {
      expect(badge.earned).toHaveLength(1);
      expect(badge.earned[0]?.flightId).toBe(first);
      expect(badge.tier).not.toBeNull();
    }
    expect(badgesOfFlight(states, 'none')).toEqual([]);
  });
});
