// The flight service end to end: telemetry in, a stored flight and tour
// progress out, with a real flight library in a temporary folder.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import {
  Evidence,
  KnotsPerMeterPerSecond,
  parseXPlaneLogbook,
  type LogbookEntry,
  LegOrder,
  LegOutcome,
  RecorderState,
  TourStatus,
  type FlightSample,
  type RecorderStatus,
  type Tour,
} from '@xtour/core';
import { FlightLibrary } from '@xtour/api';
import { SimEventKind } from '@xtour/xplane';
import { FlightService, FlightServiceErrorCode, nearestAirport } from '../flight-service';

const A = { ident: 'AAAA', name: 'Alpha', latitude: 50, longitude: 8.6 };
const B = { ident: 'BBBB', name: 'Bravo', latitude: 50.2, longitude: 8.6 };
const C = { ident: 'CCCC', name: 'Charlie', latitude: 50.4, longitude: 8.6 };
const TourId = '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d';
const SampleMs = 200;
const MetersPerDegree = 111_120;

const baseTour = {
  id: TourId,
  name: 'Test tour',
  stops: [A, B, C],
  legs: [
    { from: 'AAAA', to: 'BBBB', alternates: [], waypoints: [], rules: null },
    { from: 'BBBB', to: 'CCCC', alternates: [], waypoints: [], rules: null },
  ],
  rules: {
    legOrder: LegOrder.inOrder,
    diversion: { allowed: true, credit: 'completed' },
    teleportDetection: true,
    flightRules: 'any',
    validity: null,
    allowedAircraft: null,
  },
  progress: {
    status: TourStatus.planned,
    completedLegs: [],
    legs: [],
    startedAt: null,
    completedAt: null,
  },
} as unknown as Tour;

let directory: string;
let clock: number;
let tours: Map<string, Tour>;
let statuses: RecorderStatus[];
/** Tour writes still to refuse, as a sync tool holding the file would. */
let lockedTourWrites: number;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-flight-service-'));
  clock = Date.parse('2027-06-15T07:00:00Z');
  tours = new Map([[TourId, baseTour]]);
  statuses = [];
  lockedTourWrites = 0;
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

let ids = 0;
function service(
  airports: readonly (typeof A)[] = [A, B, C],
  logbook?: () => Promise<{ entries: readonly LogbookEntry[]; changed: boolean }>,
) {
  return new FlightService({
    ...(logbook === undefined ? {} : { logbook }),
    flights: new FlightLibrary(directory),
    tours: {
      get: async (id) => tours.get(id),
      modify: async (id, change) => {
        const tour = tours.get(id);
        if (tour === undefined) return undefined;
        const changed = await change(tour);
        if (changed !== undefined && lockedTourWrites > 0) {
          lockedTourWrites -= 1;
          throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
        }
        if (changed !== undefined) tours.set(id, changed);
        return changed ?? tour;
      },
    },
    airports: () => airports,
    newId: () => `11111111-1111-4111-8111-${String(++ids).padStart(12, '0')}`,
    application: 'test',
    now: () => new Date(clock),
    logger: pino({ level: 'silent' }),
    onChanged: (status) => statuses.push(status),
  });
}

/** Flies north from `from`: taxi, roll, `nm` in the air, landing roll, stop. */
function flyNorth(
  target: FlightService,
  from: { latitude: number; longitude: number },
  nm: number,
  part: { readonly begins?: 'in the air'; readonly ends?: 'in the air' } = {},
) {
  let latitude = from.latitude;
  const ground: [number, number, boolean][] = [
    [20, 10, true],
    [10, 60, true],
  ];
  const landing: [number, number, boolean][] = [
    [10, 30, true],
    [10, 0, true],
  ];
  const phases: [seconds: number, knots: number, onGround: boolean][] = [
    ...(part.begins === undefined ? ground : []),
    [(nm * 3600) / 120, 120, false],
    ...(part.ends === undefined ? landing : []),
  ];
  for (const [seconds, knots, onGround] of phases) {
    for (let step = 0; step < (seconds * 1000) / SampleMs; step += 1) {
      clock += SampleMs;
      latitude += (knots * 1852 * (SampleMs / 1000)) / 3600 / MetersPerDegree;
      const sample: FlightSample = {
        latitude,
        longitude: from.longitude,
        elevationMeters: onGround ? 100 : 600,
        groundSpeedMetersPerSecond: knots / KnotsPerMeterPerSecond,
        trueHeadingDegrees: 0,
        indicatedAirspeedKnots: onGround ? 0 : knots,
        onGroundAny: onGround ? 1 : 0,
        paused: 0,
        simSpeed: 1,
        simSpeedActual: 1,
        groundSpeedMultiplier: 1,
        inReplay: 0,
      };
      target.telemetry(sample);
    }
  }
  return { latitude, longitude: from.longitude };
}

describe('FlightService', () => {
  it('names the nearest airport within the match radius only', () => {
    expect(nearestAirport({ latitude: 50.01, longitude: 8.6 }, [A, B])?.ident).toBe('AAAA');
    expect(nearestAirport({ latitude: 50.1, longitude: 8.6 }, [A, B])).toBeUndefined();
  });

  it('validates a flown leg of the active tour and records the progress', async () => {
    const target = service();
    await target.load();
    await target.setActiveTour(TourId);
    expect(tours.get(TourId)?.progress.status).toBe(TourStatus.inProgress);

    // Leg 1 ends about 0.6 NM north of BBBB: well inside the radius.
    flyNorth(target, { latitude: A.latitude - 0.005, longitude: A.longitude }, 11);
    await target.settled();

    const progress = tours.get(TourId)?.progress;
    expect(progress?.completedLegs).toEqual([0]);
    expect(progress?.legs[0]).toMatchObject({
      outcome: LegOutcome.completed,
      evidence: 'verified',
    });
    const [summary] = await target.listFlights();
    expect(summary).toMatchObject({
      departure: 'AAAA',
      arrival: 'BBBB',
      validation: { legIndex: 0, outcome: LegOutcome.completed },
    });
    const stored = await target.flight(summary?.id ?? '');
    expect(stored.track.length).toBeGreaterThan(300);
    expect(target.status()).toMatchObject({
      state: RecorderState.idle,
      activeTourId: TourId,
      lastFlight: { id: summary?.id },
    });
    // About 330 s in the air: a progress update every 5 s, not one per sample.
    const airborne = statuses.filter((status) => status.state === RecorderState.airborne);
    expect(airborne.length).toBeGreaterThan(50);
    expect(airborne.length).toBeLessThan(80);
  });

  it('keeps the flight when its tour cannot be written, and gives the tour its result later', async () => {
    const target = service();
    await target.load();
    await target.setActiveTour(TourId);
    lockedTourWrites = 1;
    flyNorth(target, { latitude: A.latitude - 0.005, longitude: A.longitude }, 11);
    await target.settled();

    // The flight is stored with its result although the tour was locked.
    const [summary] = await target.listFlights();
    expect(summary).toMatchObject({ validation: { legIndex: 0, outcome: LegOutcome.completed } });
    expect(tours.get(TourId)?.progress.completedLegs).toEqual([]);

    // The next start gives the tour the result.
    const restarted = service();
    await restarted.load();
    await restarted.settled();
    expect(tours.get(TourId)?.progress.legs[0]).toMatchObject({
      flightId: summary?.id,
      outcome: LegOutcome.completed,
    });
    expect(await new FlightLibrary(directory).pending()).toEqual([]);
  });

  it('credits a leg saved as a situation, closed and continued later', async () => {
    const before = service();
    await before.load();
    await before.setActiveTour(TourId);
    const start = { latitude: A.latitude - 0.005, longitude: A.longitude };
    const saved = flyNorth(before, start, 6, { ends: 'in the air' });
    // Flown on for a while after saving, then X-Plane and the app are closed.
    flyNorth(before, saved, 2, { begins: 'in the air', ends: 'in the air' });
    before.connectionLost();
    await before.settled();
    expect(tours.get(TourId)?.progress.legs[0]).toMatchObject({ outcome: LegOutcome.failed });
    const [interrupted] = await before.listFlights();

    clock += 3 * 24 * 60 * 60 * 1000;
    const after = service();
    await after.load();
    const halfway = flyNorth(after, saved, 2, { begins: 'in the air', ends: 'in the air' });
    await after.settled();
    // While it is flown, it already is the flight from the departure.
    expect(after.status().current).toMatchObject({ departure: 'AAAA', startedAirborne: false });
    expect(after.snapshot()?.startedAt).toBe(interrupted?.startedAt);
    flyNorth(after, halfway, 3, { begins: 'in the air' });
    await after.settled();

    expect(tours.get(TourId)?.progress.completedLegs).toEqual([0]);
    const flights = await after.listFlights();
    expect(flights).toHaveLength(1);
    expect(flights[0]).toMatchObject({
      id: interrupted?.id,
      departure: 'AAAA',
      arrival: 'BBBB',
      validation: { legIndex: 0, outcome: LegOutcome.completed },
    });
    const rules = (await after.flight(flights[0]?.id ?? '')).validation?.rules;
    expect(rules).toContainEqual({ rule: 'resumed', outcome: 'noted', detail: null });
    expect(after.status().current).toBeNull();
  });

  it('credits a leg whose situation is loaded again without leaving X-Plane', async () => {
    const target = service();
    await target.load();
    await target.setActiveTour(TourId);
    const start = { latitude: A.latitude - 0.005, longitude: A.longitude };
    const saved = flyNorth(target, start, 6, { ends: 'in the air' });
    target.simEvent(SimEventKind.planeLoaded, 0);
    target.simEvent(SimEventKind.airportLoaded, undefined);
    flyNorth(target, saved, 5, { begins: 'in the air' });
    await target.settled();
    expect(tours.get(TourId)?.progress.completedLegs).toEqual([0]);
  });

  it('does not credit a flight that began in the air elsewhere', async () => {
    const target = service();
    await target.load();
    await target.setActiveTour(TourId);
    const start = { latitude: A.latitude - 0.005, longitude: A.longitude };
    flyNorth(target, start, 2, { ends: 'in the air' });
    target.connectionLost();
    // An approach set up from X-Plane's menu, far ahead of the interrupted flight.
    flyNorth(target, { latitude: B.latitude - 0.08, longitude: B.longitude }, 5, {
      begins: 'in the air',
    });
    await target.settled();
    expect(tours.get(TourId)?.progress.completedLegs).toEqual([]);
    expect(await target.listFlights()).toHaveLength(2);
  });

  it('keeps a test flight apart from the progress, in any leg order', async () => {
    const target = service();
    await target.load();
    await target.setActiveTour(TourId, true);
    expect(target.status().testFly).toBe(true);
    expect(tours.get(TourId)?.progress.status).toBe(TourStatus.planned);

    // The second leg first: a test flight takes any leg.
    flyNorth(target, { latitude: B.latitude - 0.005, longitude: B.longitude }, 11);
    await target.settled();
    const tour = tours.get(TourId);
    expect(tour?.progress.legs).toEqual([]);
    expect(tour?.testFly?.legs).toEqual([
      expect.objectContaining({ index: 1, outcome: LegOutcome.completed }),
    ]);

    // A new service reads the test mode back; clearing forgets the results.
    const again = service();
    await again.load();
    expect(again.status().testFly).toBe(true);
    expect((await again.clearTestFlight(TourId)).testFly).toBeUndefined();
    await again.setActiveTour(TourId);
    expect(again.status().testFly).toBe(false);
  });

  it('names the places from the tour stops when the database lacks them', async () => {
    const target = service([]);
    await target.load();
    await target.setActiveTour(TourId);
    flyNorth(target, { latitude: A.latitude - 0.005, longitude: A.longitude }, 11);
    await target.settled();
    expect((await target.listFlights())[0]).toMatchObject({ departure: 'AAAA', arrival: 'BBBB' });
  });

  it('logs flights that match no leg, and ends a flight on a crash', async () => {
    const target = service();
    await target.load();
    flyNorth(target, { latitude: 49, longitude: 8.6 }, 5);
    await target.settled();
    expect((await target.listFlights())[0]).toMatchObject({ departure: null, validation: null });

    const crash = service();
    await crash.load();
    flyNorth(crash, { latitude: 49, longitude: 8.6 }, 0);
    // Taxi and roll only, then a crash on the ground: kept as a crash.
    crash.simEvent(SimEventKind.planeCrashed, undefined);
    await crash.settled();
    expect((await crash.listFlights()).length).toBeGreaterThanOrEqual(1);
  });

  it('ignores telemetry while recording is off', async () => {
    const target = service();
    await target.load();
    target.setEnabled(false);
    flyNorth(target, { latitude: 49, longitude: 8.6 }, 5);
    await target.settled();
    expect(await target.listFlights()).toEqual([]);
    expect(target.status().enabled).toBe(false);
  });

  it('records a self-reported leg and refuses unknown tours and legs', async () => {
    const target = service();
    await target.load();
    const tour = await target.selfReport(TourId, 1);
    expect(tour.progress.legs[0]).toMatchObject({ index: 1, evidence: 'self-reported' });
    await expect(target.selfReport(TourId, 5)).rejects.toMatchObject({
      code: FlightServiceErrorCode.noSuchLeg,
    });
    await expect(
      target.setActiveTour('22222222-2222-4222-8222-222222222222'),
    ).rejects.toMatchObject({ code: FlightServiceErrorCode.noSuchTour });
  });

  it('gives the visited airports and the last landing from the logbook and the recorder', async () => {
    const entries = parseXPlaneLogbook(
      '2 270614  EDFE  EDFM   1   0.5   0.5   0.0   0.0   D-EABC  C172',
    );
    const target = service([A, B, C], async () => ({ entries, changed: false }));
    flyNorth(target, A, 12);
    await target.settled();
    expect(await target.pilotHistory()).toEqual({
      visited: ['AAAA', 'BBBB', 'EDFE', 'EDFM'],
      lastLanding: expect.objectContaining({ ident: 'BBBB', source: 'recorder' }),
      logbookFlights: 1,
      flown: [
        ['EDFE', 'EDFM'],
        ['AAAA', 'BBBB'],
      ],
    });
    expect((await service().pilotHistory()).logbookFlights).toBe(0);
  });

  it("lists X-Plane's logbook lines, the latest first", async () => {
    const entries = parseXPlaneLogbook(
      [
        '2 270614  EDFE  EDFM   1   0.5   0.5   0.0   0.0   D-EABC  C172',
        '2 270615  EDFM  EDFE   2   0.6   0.6   0.0   0.0   D-EABC  C172',
      ].join('\n'),
    );
    const target = service([A, B, C], async () => ({ entries, changed: false }));
    expect((await target.logbook()).entries.map((entry) => entry.to)).toEqual(['EDFE', 'EDFM']);
    expect((await service().logbook()).entries).toEqual([]);
  });

  it('gives the statistics of the logbook and the recorder, with the routes flown', async () => {
    const entries = parseXPlaneLogbook(
      '2 260307  EDFE  EDFM   1   1.5   1.5   0.0   0.0   D-EABC  C172',
    );
    const target = service([A, B, C], async () => ({ entries, changed: false }));
    flyNorth(target, A, 12);
    await target.settled();
    const { statistics, flown } = await target.statistics(() => undefined);
    expect(statistics).toMatchObject({ flights: 2, sources: { logbook: 1, recorded: 1 } });
    expect(flown).toEqual([
      ['EDFE', 'EDFM'],
      ['AAAA', 'BBBB'],
    ]);
  });

  it('matches the active tour to new logbook lines, once', async () => {
    const entries = parseXPlaneLogbook(
      '2 270615  AAAA  BBBB   1   0.5   0.5   0.0   0.0   D-EABC  C172',
    );
    let changed = false;
    const target = service([A, B, C], async () => ({ entries, changed }));
    await target.setActiveTour(TourId);
    expect(tours.get(TourId)?.progress.legs).toEqual([
      expect.objectContaining({ index: 0, evidence: Evidence.matched }),
    ]);
    changed = true;
    expect(await target.matchLogbook()).toBeUndefined();
  });

  it('keeps going when the logbook cannot be read', async () => {
    const target = service([A, B, C], async () => {
      throw new Error('locked');
    });
    expect((await target.pilotHistory()).visited).toEqual([]);
  });
});
