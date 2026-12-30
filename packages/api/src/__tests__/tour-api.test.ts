import { AircraftProfileLibrary } from '../aircraft-profile-library';
import { afterEach, describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync } from 'fflate';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  AircraftClassId,
  GrandStageBy,
  GrandTourExamples,
  SeriesPresets,
  CheckCode,
  FlightRules,
  TourType,
  TourStatus,
  parseLnmpln,
  RouteTopology,
  seedFromText,
  type AirportDetail,
  type AirportSummary,
  type GeneratorAirport,
  CyclingRace,
  recordLegResult,
  selfReportedLeg,
  type CyclingEdition,
  SightIndex,
  SightKind,
  LineReading,
  ScheduleImportStage,
  TimeBasis,
  TimetableFormat,
  TimetableLayout,
  type ScheduleImportProgress,
} from '@xtour/core';
import type { AirportSource } from '../airport-source';
import {
  AddEventInput,
  AirlineNetworkInput,
  AirlineTourInput,
  PlanFlyInInput,
  ComposeHybridInput,
  GenerateCandidatesInput,
  GrandTourRequestInput,
  PreviewSeriesInput,
  SaveHybridTourInput,
  SaveTourInput,
  UpdateTourInput,
} from '../api-inputs';
import { ProvenanceKind } from '../provenance';
import { ApiError, ApiErrorCode, TourApi } from '../tour-api';
import { TourLibrary } from '../tour-library';
import { AwardLibrary } from '../award-library';
import { BadgeStore } from '../badge-store';
import { GrandTourLibrary } from '../grand-tour-library';
import { SeriesLibrary } from '../series-library';
import { ImportTimetableInput, TimetableLibrary } from '../timetable-library';
import { EventFile, EventLibrary } from '../event-library';
import { AirlineData } from '../airline-data';
import { ScheduleData } from '../schedule-data';
import { DatabaseSync } from 'node:sqlite';
import { testNavdata } from './navdata-fixture';
import { sampleTour } from './tour-fixture';
import { readPackage, writePackage } from '../tour-package';

/** A 900 m grass strip; a grid of them 0.5° apart around 49°N 30°E. */
function field(ident: string, latitude: number, longitude: number): GeneratorAirport {
  return {
    ident,
    name: `Field ${ident}`,
    latitude,
    longitude,
    kind: 'land',
    closed: false,
    isoCountry: 'UA',
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [{ lengthMeters: 900, surface: 'grass' }],
  };
}
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 10; row += 1) {
  for (let column = 0; column < 10; column += 1) {
    pool.push(field(`G${row}${column}`, 47 + row * 0.5, 27 + column * 0.6));
  }
}
pool.push({ ...field('MIL1', 49.6, 30.1), military: true });

const source: AirportSource = {
  search: (query) =>
    pool
      .filter((airport) => airport.ident.startsWith(query))
      .map((airport) => ({ ident: airport.ident }) as AirportSummary),
  airport: (ident) =>
    ident === 'HELI' || pool.some((airport) => airport.ident === ident)
      ? ({ ident } as AirportDetail)
      : undefined,
  generatorPool: () => pool,
  ourAirportsSnapshot: () => '2026-12-04',
};

const now = new Date('2027-06-15T06:00:00.000Z');
let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

const present = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing');
  return value;
};

const loopRequest = GenerateCandidatesInput.parse({
  topology: RouteTopology.radialLoop,
  departure: 'G55',
  stops: 3,
  aircraftClass: AircraftClassId.lightPiston,
  seed: 7,
  plannedAt: '2027-06-15T06:00:00Z',
});

let ids = 0;
async function withLibrary() {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
  const library = new TourLibrary(path.join(directory, 'tours'), 'test');
  let tick = 0;
  const api = new TourApi({
    airports: source,
    tours: library,
    // Each call a second later, so the library's order is fixed.
    now: () => new Date(now.getTime() + (tick += 1) * 1000),
    newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
  });
  return { api, library };
}

describe('tour API', () => {
  it('searches and cites its sources', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const result = api.searchAirports({ query: 'G5' });
    expect(result.airports).toHaveLength(10);
    expect(result.provenance.kind).toBe(ProvenanceKind.sourced);
    expect(result.provenance.sources.join(' ')).toContain('snapshot of 2026-12-04');
  });

  it('says when an airport is unknown', () => {
    const api = new TourApi({ airports: source });
    expect(() => api.getAirport({ ident: 'NONE' })).toThrow(ApiError);
  });

  it('generates with a text seed and now as the planned time', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const input = GenerateCandidatesInput.parse({
      topology: RouteTopology.radialLoop,
      departure: 'g55',
      stops: 3,
      aircraftClass: AircraftClassId.lightPiston,
      seed: 'test',
    });
    const result = api.generateCandidates(input);
    expect(result.request.seed).toBe(seedFromText('test'));
    expect(result.request.plannedAt).toBe(now.toISOString());
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.provenance.kind).toBe(ProvenanceKind.calculated);
    expect(result.provenance.method).toContain('WMM2025');
  });

  it('scores sights with the shipped set when asked, and saves the same route', async () => {
    const sights = new SightIndex(
      Array.from({ length: 40 }, (_, n) => ({
        id: n + 1,
        latitude: 48.5 + (n % 8) * 0.15,
        longitude: 28.5 + Math.floor(n / 8) * 0.3,
        sitelinks: 20,
        kind: SightKind.lake,
      })),
    );
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      sights: () => sights,
    });
    const request = GenerateCandidatesInput.parse({ ...loopRequest, preferSights: true });
    const result = api.generateCandidates(request);
    expect(result.request.preferSights).toBe(true);
    const best = present(result.candidates[0]);
    expect(best.score.sights).toBeDefined();
    expect(api.generateCandidates(loopRequest).candidates[0]?.score.sights).toBeUndefined();
    const saved = await api.saveTour(
      SaveTourInput.parse({ name: 'Lakes', request: result.request, rank: 1 }),
    );
    expect(saved.tour.stops.map((stop) => stop.ident)).toEqual(
      best.airports.map((airport) => airport.ident),
    );
  });

  it('saves the places to fly over as waypoints of the legs that pass them', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const api = new TourApi({
      airports: source,
      tours: new TourLibrary(path.join(directory, 'tours'), 'test'),
      now: () => now,
    });
    // Between G55 (49.5, 30) and its neighbours, off every airport.
    const place = { name: 'Tower', latitude: 49.7, longitude: 30.3 };
    const request = GenerateCandidatesInput.parse({ ...loopRequest, mustPass: [place] });
    const best = present(api.generateCandidates(request).candidates[0]);
    const saved = await api.saveTour(
      SaveTourInput.parse({
        name: 'Tower',
        request: api.generateCandidates(request).request,
        rank: 1,
      }),
    );
    const waypoints = saved.tour.legs.flatMap((leg) => leg.waypoints);
    expect(waypoints).toEqual([{ ident: null, radiusNm: null, ...place }]);
    expect(saved.tour.legs.map((leg) => leg.distanceNm)).toEqual(
      best.legs.map((leg) => leg.distanceNm),
    );
  });

  it('finds alternates by the generator’s rules: closest first, no military', () => {
    const api = new TourApi({ airports: source, now: () => now });
    const result = api.getAlternates({
      ident: 'G55',
      aircraftClass: AircraftClassId.lightPiston,
      count: 5,
    });
    expect(result.radiusNm).toBe(50);
    expect(result.alternates).toHaveLength(5);
    const distances = result.alternates.map((alternate) => alternate.distanceNm);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    expect(result.alternates.some((alternate) => alternate.ident === 'MIL1')).toBe(false);
    expect(result.variation).toBeGreaterThan(0);
  });

  it('refuses alternates for an unknown airport or one that is no land airport', () => {
    const api = new TourApi({ airports: source });
    const ask = (ident: string) => () =>
      api.getAlternates({ ident, aircraftClass: AircraftClassId.stol });
    expect(ask('NONE')).toThrow(expect.objectContaining({ code: ApiErrorCode.notFound }));
    expect(ask('HELI')).toThrow(expect.objectContaining({ code: ApiErrorCode.notUsable }));
  });

  it('joins pieces of candidates into a hybrid, compares it, and saves it as a tour', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const first = present(generated.candidates[0]);
    const second = present(generated.candidates[1]);
    const sections = [
      { rank: 1, from: 0, to: 2 },
      { rank: 2, from: 2, to: 4 },
    ];
    const hybrid = api.composeHybrid(
      ComposeHybridInput.parse({ request: generated.request, sections }),
    );
    const expected = [
      ...first.airports.slice(0, 3).map((airport) => airport.ident),
      ...second.airports
        .slice(2, 5)
        .map((airport) => airport.ident)
        .filter((ident, index) => index > 0 || ident !== first.airports[2]?.ident),
    ];
    expect(hybrid.candidate.airports.map((airport) => airport.ident)).toEqual(expected);
    expect(hybrid.candidate.score.total).toBeGreaterThan(0);
    expect(hybrid.sources.map((source) => [source.run, source.rank])).toEqual([
      [0, 1],
      [0, 2],
    ]);
    expect(hybrid.sources[0]?.total).toBe(first.score.total);

    const { tour } = await api.saveHybridTour(
      SaveHybridTourInput.parse({ name: 'Hybrid', request: generated.request, sections }),
    );
    expect(tour.stops.map((stop) => stop.ident)).toEqual(expected);
    expect(tour.generation).toMatchObject({ rank: 1, hybrid: sections });
    expect(() =>
      api.composeHybrid(
        ComposeHybridInput.parse({
          request: generated.request,
          sections: [{ rank: 9, from: 0, to: 1 }],
        }),
      ),
    ).toThrow(expect.objectContaining({ code: ApiErrorCode.badHybrid }));
  });

  it('takes hybrid pieces from another run and keeps that run with the saved tour', async () => {
    const { api } = await withLibrary();
    const own = api.generateCandidates(loopRequest);
    const other = api.generateCandidates({ ...loopRequest, seed: 8 });
    const mine = present(own.candidates[0]);
    const theirs = present(other.candidates[1]);
    const sections = [
      { rank: 1, from: 0, to: 2 },
      { run: 1, rank: 2, from: 2, to: 4 },
    ];
    const input = { request: own.request, otherRequests: [other.request], sections };
    const hybrid = api.composeHybrid(ComposeHybridInput.parse(input));
    const idents = hybrid.candidate.airports.map((airport) => airport.ident);
    expect(idents.slice(0, 3)).toEqual(mine.airports.slice(0, 3).map((airport) => airport.ident));
    expect(idents).toEqual(expect.arrayContaining([theirs.airports[3]?.ident]));
    expect(hybrid.sources).toEqual([
      { run: 0, rank: 1, total: mine.score.total, totalNm: mine.totalNm },
      { run: 1, rank: 2, total: theirs.score.total, totalNm: theirs.totalNm },
    ]);
    // Scored in the context of the hybrid's own request.
    expect(hybrid.request).toEqual(own.request);

    const { tour } = await api.saveHybridTour(
      SaveHybridTourInput.parse({ ...input, name: 'Two runs' }),
    );
    expect(tour.stops.map((stop) => stop.ident)).toEqual(idents);
    expect(tour.generation).toMatchObject({
      rank: 1,
      hybrid: sections,
      hybridRequests: [other.request],
    });

    const refuse = (change: object) => () =>
      api.composeHybrid(ComposeHybridInput.parse({ ...input, ...change }));
    expect(refuse({ otherRequests: [] })).toThrow(
      expect.objectContaining({ code: ApiErrorCode.badHybrid }),
    );
    expect(
      refuse({
        otherRequests: [{ ...other.request, aircraftClass: AircraftClassId.stol }],
      }),
    ).toThrow(expect.objectContaining({ code: ApiErrorCode.badHybrid }));
  });

  it('plans a fly-in group: one event tour from each base, sharing a tag', async () => {
    const { api, library } = await withLibrary();
    const input = PlanFlyInInput.parse({
      bases: ['g00', 'G09', 'g00', 'G99', 'NOPE'],
      request: {
        topology: RouteTopology.pointToPoint,
        departure: 'G00',
        destination: 'G99',
        stops: 4,
        aircraftClass: AircraftClassId.lightPiston,
        seed: 3,
        event: {
          name: 'Grid fly-in',
          url: null,
          startDate: '2027-07-20',
          endDate: '2027-07-26',
        },
      },
    });
    const result = await api.planFlyIn(input);
    expect(result.tag).toBe('fly-in: Grid fly-in');
    expect(result.tours.map((tour) => tour.base)).toEqual(['G00', 'G09']);
    expect(result.failed.map((entry) => entry.base)).toEqual(['G99', 'NOPE']);
    for (const { tourId } of result.tours) {
      const tour = present(await library.get(tourId));
      expect(tour.tags).toEqual(['fly-in: Grid fly-in']);
      expect(tour.type).toBe('event-destination');
      expect(present(tour.stops.at(-1)).ident).toBe('G99');
      expect(Date.parse(present(tour.legs.at(-1)).arriveAt)).toBeLessThan(
        Date.parse('2027-07-20T00:00:00Z'),
      );
    }
    await expect(
      api.planFlyIn(
        PlanFlyInInput.parse({ ...input, request: { ...input.request, event: undefined } }),
      ),
    ).rejects.toMatchObject({ code: ApiErrorCode.badEvent });
  });

  it('plans an event tour to land before the event opens, and saves it as one', async () => {
    const { api } = await withLibrary();
    const event = {
      name: 'Grid fly-in',
      url: 'https://example.org/fly-in',
      startDate: '2027-07-20',
      endDate: '2027-07-26',
    };
    const input = GenerateCandidatesInput.parse({
      topology: RouteTopology.pointToPoint,
      departure: 'g00',
      destination: 'g99',
      stops: 6,
      aircraftClass: AircraftClassId.lightPiston,
      seed: 5,
      event,
    });
    const generated = api.generateCandidates(input);
    expect(generated.candidates.length).toBeGreaterThan(0);
    for (const candidate of generated.candidates) {
      const arrival = present(candidate.legs.at(-1)).arriveAt;
      expect(Date.parse(arrival)).toBeLessThan(Date.parse('2027-07-20T00:00:00Z'));
    }
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'To the fly-in', request: generated.request, rank: 1 }),
    );
    expect(tour.type).toBe('event-destination');
    expect(tour.event).toEqual(event);
    const fixed = api.generateCandidates({ ...input, plannedAt: '2027-07-25T07:00:00.000Z' });
    expect(fixed.request.plannedAt).toBe('2027-07-25T07:00:00.000Z');
    expect(() =>
      api.generateCandidates(GenerateCandidatesInput.parse({ ...input, destination: undefined })),
    ).toThrow(expect.objectContaining({ code: ApiErrorCode.badEvent }));
    expect(
      GenerateCandidatesInput.safeParse({
        ...input,
        event: { ...event, endDate: '2027-07-01' },
      }).success,
    ).toBe(false);
  });

  it('saves the candidate the engine makes again, never one sent by the caller', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const input = SaveTourInput.parse({ name: 'Grid loop', request: generated.request, rank: 2 });
    const { tour } = await api.saveTour(input);
    const candidate = present(generated.candidates[1]);
    expect(tour.stops.map((stop) => stop.ident)).toEqual(
      candidate.airports.map((airport) => airport.ident),
    );
    expect(tour.legs).toEqual(
      candidate.legs.map((leg) => ({ ...leg, waypoints: [], rules: null, booklet: null })),
    );
    expect(tour).toMatchObject({ type: 'radial-loop', version: '1.0.0', generation: { rank: 2 } });
    expect(tour.stops.at(-1)?.role).toBe('return');
    await expect(api.saveTour({ ...input, rank: 10 })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchCandidate,
    });
  });

  it('edits a route and works every figure out again, keeping the old version', async () => {
    const { api, library } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Edit me', request: generated.request, rank: 1 }),
    );
    const before = tour.stops.map((stop) => stop.ident);
    const { tour: edited } = await api.editTour({
      id: tour.id,
      edits: [
        { kind: 'replace', index: 1, ident: 'G44' },
        { kind: 'move', from: 1, to: 2 },
      ],
    });
    const after = edited.stops.map((stop) => stop.ident);
    expect(after[2]).toBe('G44');
    expect(after[0]).toBe(after.at(-1));
    expect(after).not.toEqual(before);
    expect(edited.legs).toHaveLength(after.length - 1);
    expect(edited.legs[1]?.to).toBe('G44');
    expect(edited.generation?.edited).toBe(true);
    expect(edited.version).toBe('1.0.1');
    expect(edited.stops.find((stop) => stop.ident === 'G44')?.origin).toBe('user');
    expect(await library.history(tour.id)).toHaveLength(1);

    await expect(
      api.editTour({ id: tour.id, edits: [{ kind: 'replace', index: 0, ident: 'NONE' }] }),
    ).rejects.toMatchObject({ code: ApiErrorCode.notFound });
    await expect(
      api.editTour({ id: tour.id, edits: [{ kind: 'remove', index: 9 }] }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badEdit });
  });

  it('keeps the results of flown legs that an edit only moves, and counts those it drops', async () => {
    const { api, library } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Flown', request: generated.request, rank: 1 }),
    );
    const last = tour.legs.length - 1;
    await library.modify(tour.id, (current) =>
      recordLegResult(current, selfReportedLeg(current, last, now), now),
    );
    // A stop put in after the base moves every leg but the first one place on.
    const added = await api.editTour({
      id: tour.id,
      edits: [{ kind: 'add', index: 1, ident: 'G44' }],
    });
    expect(added.droppedResults).toBe(0);
    expect(added.tour.progress.completedLegs).toEqual([last + 1]);
    expect(added.tour.progress.legs[0]).toMatchObject({
      index: last + 1,
      from: tour.legs[last]?.from,
      to: tour.legs[last]?.to,
    });
    // Removing the last stop before the return joins the flown leg with another: dropped.
    const editable = added.tour.stops.length - 1;
    const removed = await api.editTour({
      id: tour.id,
      edits: [{ kind: 'remove', index: editable - 1 }],
    });
    expect(removed.droppedResults).toBe(1);
    expect(removed.tour.progress.completedLegs).toEqual([]);
  });

  it('copies, updates, lists and deletes tours', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Base', request: generated.request, rank: 1, tags: ['grid'] }),
    );
    const { tour: copy } = await api.copyTour({ id: tour.id });
    expect(copy.id).not.toBe(tour.id);
    expect(copy.name).toBe('Base (2)');
    const { tour: updated } = await api.updateTour({
      id: copy.id,
      favorite: true,
      plannedAt: '2027-12-15T06:00:00Z',
    });
    expect(updated.legs[0]?.departAt.startsWith('2027-12-15')).toBe(true);
    const listed = await api.listTours({});
    expect(listed.tours.map((summary) => summary.id)).toEqual([copy.id, tour.id]);
    expect((await api.listTours({ tag: 'GRID' })).tours).toHaveLength(2);
    expect((await api.listTours({ favorite: true })).tours).toHaveLength(1);
    await api.removeTour({ id: copy.id });
    expect((await api.listTours({})).tours).toHaveLength(1);
    await expect(api.getTour({ id: copy.id })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchTour,
    });
  });

  it('flies a saved tour in another aircraft: its times and warnings follow', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Loop', request: generated.request, rank: 1 }),
    );
    const { tour: jet } = await api.updateTour(
      UpdateTourInput.parse({ id: tour.id, aircraftClass: 'jet' }),
    );
    expect(jet.aircraft.classId).toBe('jet');
    expect(jet.stops.map((stop) => stop.ident)).toEqual(tour.stops.map((stop) => stop.ident));
    expect(jet.totals.flightMinutes).toBeLessThan(tour.totals.flightMinutes);
  });

  it("checks a tour's runways against the aircraft Little Navmap has open", async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Loop', request: generated.request, rank: 1 }),
    );
    await expect(
      api.updateTour(UpdateTourInput.parse({ id: tour.id, aircraftPerformance: 'littleNavmap' })),
    ).rejects.toMatchObject({ code: ApiErrorCode.notFound });
  });

  it("checks a tour's runways against one of the pilot's aircraft profiles", async () => {
    const profiles = new AircraftProfileLibrary(await mkdtemp(path.join(os.tmpdir(), 'xtour-p-')));
    const api = new TourApi({
      airports: source,
      tours: new TourLibrary(path.join(await mkdtemp(path.join(os.tmpdir(), 'xtour-t-'))), 'test'),
      aircraftProfiles: profiles,
      now: () => now,
    });
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Loop', request: generated.request, rank: 1 }),
    );
    const saved = await api.saveAircraftProfile({
      profile: {
        name: 'Skyhawk',
        aircraftType: 'C172',
        source: 'manual',
        fileName: null,
        fuelUnit: 'gal',
        jetFuel: false,
        usableFuel: 53,
        taxiFuel: null,
        cruise: { speedKts: 115, fuelFlowPerHour: 9 },
        climb: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
        descent: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
        minRunwayFeet: 1500,
      },
    });
    const { tour: checked } = await api.updateTour(
      UpdateTourInput.parse({ id: tour.id, aircraftPerformance: { profileId: saved.id } }),
    );
    expect(checked.aircraft.performance).toMatchObject({ name: 'Skyhawk', cruiseKts: 115 });
    // The loop's airports all take a Skyhawk; a jet that needs 9000 ft fits none.
    expect(await api.toursForAircraft({ id: saved.id })).toMatchObject({
      profile: 'Skyhawk',
      unfit: [],
    });
    const heavy = await api.saveAircraftProfile({
      profile: {
        name: 'Heavy',
        aircraftType: 'B744',
        source: 'manual',
        fileName: null,
        fuelUnit: 'lbs',
        jetFuel: true,
        usableFuel: 300000,
        taxiFuel: null,
        cruise: { speedKts: 490, fuelFlowPerHour: 25000 },
        climb: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
        descent: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
        minRunwayFeet: 30000,
      },
    });
    const unfit = await api.toursForAircraft({ id: heavy.id });
    expect(unfit.unfit).toEqual([
      { tourId: tour.id, airports: [...new Set(tour.stops.map((stop) => stop.ident))] },
    ]);
    await expect(
      api.updateTour(
        UpdateTourInput.parse({
          id: tour.id,
          aircraftPerformance: { profileId: '00000000-0000-4000-8000-000000000999' },
        }),
      ),
    ).rejects.toMatchObject({ code: ApiErrorCode.notFound });
  });

  it('reverses a tour into a new one, carrying the leg rules that fit', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Loop', request: generated.request, rank: 1 }),
    );
    const first = tour.legs[0];
    if (first === undefined) throw new Error('no legs');
    await api.updateTour(
      UpdateTourInput.parse({
        id: tour.id,
        legs: [
          {
            index: 0,
            rules: { maxTouchdownFpm: 300, departureWindow: { from: '06:00', to: '08:00' } },
            booklet: { en: 'Follow the river.' },
          },
        ],
      }),
    );
    const { tour: reversed } = await api.reverseTour({ id: tour.id });
    const route = tour.stops.map((stop) => stop.ident);
    expect(reversed.id).not.toBe(tour.id);
    expect(reversed.name).toBe('Loop (reverse)');
    expect(reversed.version).toBe('1.0.0');
    expect(reversed.stops.map((stop) => stop.ident)).toEqual([...route].reverse());
    expect(reversed.progress.legs).toEqual([]);
    // The first leg, flown back, is now the last.
    const back = reversed.legs.at(-1);
    expect([back?.from, back?.to]).toEqual([first.to, first.from]);
    expect(back?.rules).toEqual({ maxTouchdownFpm: 300 });
    expect(back?.booklet).toBeNull();
    expect((await api.getTour({ id: tour.id })).tour.stops.map((stop) => stop.ident)).toEqual(
      route,
    );
  });

  it('sets the tour rules and a leg rules, which a route edit keeps', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Rules', request: generated.request, rank: 1 }),
    );
    const input = UpdateTourInput.parse({
      id: tour.id,
      rules: {
        ...tour.rules,
        legOrder: 'any-order',
        validity: { from: '2027-06-01', to: null },
        allowedAircraft: { categories: [], icaoTypes: ['C172'], maxMtowKg: null },
      },
      legs: [
        {
          index: 1,
          rules: {
            altitudeBand: { minFeet: 3000, maxFeet: 5500 },
            departureWindow: { from: '06:00', to: '09:30' },
            maxTouchdownFpm: 300,
          },
          waypoints: [{ ident: 'G33', name: null, latitude: 1, longitude: 1, radiusNm: 2 }],
        },
      ],
    });
    const { tour: updated } = await api.updateTour(input);
    expect(updated.rules.legOrder).toBe('any-order');
    expect(updated.legs[0]?.rules).toBeNull();
    expect(updated.legs[1]?.rules?.departureWindow).toEqual({ from: '06:00', to: '09:30' });
    expect((await api.getTour({ id: tour.id })).tour.legs[1]?.waypoints).toHaveLength(1);

    const last = updated.stops.length - 1;
    const { tour: edited } = await api.editTour({
      id: tour.id,
      edits: [{ kind: 'remove', index: last - 1 }],
    });
    expect(edited.legs[1]?.rules?.maxTouchdownFpm).toBe(300);

    // Briefings: a leg's text alone leaves its rules; titles reach the list.
    const { tour: briefed } = await api.updateTour(
      UpdateTourInput.parse({
        id: tour.id,
        briefings: { uk: { title: 'Правила', text: '# Вітаємо\n<b>Без</b> HTML' } },
        legs: [{ index: 1, booklet: { en: 'Fuel at the **first** stop.' } }],
      }),
    );
    expect(briefed.briefings?.['uk']?.text).toBe('# Вітаємо\nБез HTML');
    expect(briefed.legs[1]?.booklet).toEqual({ en: 'Fuel at the **first** stop.' });
    expect(briefed.legs[1]?.rules?.maxTouchdownFpm).toBe(300);
    const listed = await api.listTours({ query: 'вітаємо' });
    expect(listed.tours[0]?.titles).toEqual({ uk: 'Правила' });
    expect(() =>
      UpdateTourInput.parse({ id: tour.id, briefings: { 'not a code': { title: '', text: '' } } }),
    ).toThrow();
    await expect(
      api.updateTour({ id: tour.id, legs: [{ index: 40, rules: null, waypoints: [] }] }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badEdit });

    // Scenery: idents as the database spells them; only http(s) links.
    const { tour: scenic } = await api.updateTour(
      UpdateTourInput.parse({
        id: tour.id,
        scenery: [
          {
            name: ' Field <i>G33</i> ',
            url: 'https://example.org/g33',
            ident: 'g33',
            payware: false,
            required: true,
          },
          {
            name: 'Mesh',
            url: 'http://example.org/mesh',
            ident: null,
            payware: true,
            required: false,
          },
          {
            name: 'New strip',
            url: 'https://example.org/new',
            ident: 'zz9',
            payware: false,
            required: false,
          },
        ],
      }),
    );
    expect(scenic.scenery?.map((item) => [item.name, item.ident])).toEqual([
      ['Field G33', 'G33'],
      ['Mesh', null],
      ['New strip', 'ZZ9'],
    ]);
    expect(scenic.briefings?.['uk']?.title).toBe('Правила');
    expect(() =>
      UpdateTourInput.parse({
        id: tour.id,
        scenery: [
          { name: 'Bad', url: 'javascript:alert(1)', ident: null, payware: false, required: false },
        ],
      }),
    ).toThrow();

    // A touch and go takes its place and name from the database.
    const base = briefed.stops[0];
    const { tour: touched } = await api.updateTour({
      id: tour.id,
      legs: [
        {
          index: 1,
          waypoints: [
            {
              ident: base?.ident.toLowerCase() ?? '',
              name: 'whatever',
              latitude: 0,
              longitude: 0,
              radiusNm: 5,
              action: 'touch-and-go' as const,
            },
            { ident: 'G33', name: null, latitude: 1, longitude: 1, radiusNm: 2 },
            {
              ident: base?.ident ?? '',
              name: null,
              latitude: 0,
              longitude: 0,
              radiusNm: null,
              action: 'low-pass' as const,
            },
          ],
        },
      ],
    });
    expect(touched.legs[1]?.waypoints).toMatchObject([
      {
        ident: base?.ident,
        name: base?.name,
        latitude: base?.latitude,
        longitude: base?.longitude,
        radiusNm: null,
        action: 'touch-and-go' as const,
      },
      { ident: 'G33', name: null, latitude: 1, longitude: 1, radiusNm: 2 },
      { ident: base?.ident, name: base?.name, latitude: base?.latitude, action: 'low-pass' },
    ]);
    await expect(
      api.updateTour({
        id: tour.id,
        legs: [
          {
            index: 1,
            waypoints: [
              {
                ident: 'ZZZZ',
                name: null,
                latitude: 1,
                longitude: 1,
                radiusNm: null,
                action: 'touch-and-go' as const,
              },
            ],
          },
        ],
      }),
    ).rejects.toMatchObject({ code: ApiErrorCode.notFound });
  });

  it('checks a tour before publishing and names its author', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Check', request: generated.request, rank: 1 }),
    );
    const codes = async () =>
      (await api.checkTour({ id: tour.id })).findings.map((finding) => finding.code);
    expect(await codes()).toContain(CheckCode.noAuthor);
    const { tour: named } = await api.updateTour({ id: tour.id, authorName: '  Pilot  ' });
    expect(named.author.name).toBe('Pilot');
    expect(await codes()).not.toContain(CheckCode.noAuthor);
    const { tour: anonymous } = await api.updateTour({ id: tour.id, authorName: '' });
    expect(anonymous.author.name).toBeNull();
  });

  it('writes one FMS plan per leg', async () => {
    const { api, library } = await withLibrary();
    const folder = path.join(present(directory), 'X-Plane 12', 'Output', 'FMS plans');
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Grid loop', request: generated.request, rank: 1 }),
    );
    const result = await api.exportFms({ id: tour.id, folder });
    expect(result.files).toHaveLength(tour.legs.length);
    const own = present(result.files[0]);
    expect(path.basename(own)).toMatch(/^G55-G\d\d\.fms$/);
    const first = await readFile(own, 'utf8');
    expect(first).toContain('ADEP G55');
    // Again: the same files, whatever cycle they were written in.
    await writeFile(own, first.replace(/^CYCLE .*$/m, 'CYCLE 2401'));
    expect((await api.exportFms({ id: tour.id, folder })).files).toEqual(result.files);
    expect(await readFile(own, 'utf8')).toBe(first);
    // Somebody else's plan of that name stays.
    await writeFile(own, 'mine');
    const again = await api.exportFms({ id: tour.id, folder });
    expect(again.files[0]).toBe(own.replace(/\.fms$/, '-2.fms'));
    expect(await readFile(own, 'utf8')).toBe('mine');
    const withoutXPlane = new TourApi({ airports: source, tours: library });
    await expect(withoutXPlane.exportFms({ id: tour.id })).rejects.toMatchObject({
      code: ApiErrorCode.noFmsFolder,
    });
  });

  it('saves a hub and spoke tour, flown in any order', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates({
      ...loopRequest,
      topology: RouteTopology.hubAndSpoke,
      stops: 3,
      spokeStops: 1,
    });
    expect(generated.candidates.length).toBeGreaterThan(0);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Spokes', request: generated.request, rank: 1 }),
    );
    expect(tour.type).toBe(TourType.hubAndSpoke);
    expect(tour.rules.legOrder).toBe('any-order');
    expect(tour.stops.filter((stop) => stop.ident === 'G55')).toHaveLength(4);
    expect(tour.stops.at(-1)?.role).toBe('return');
    // Taking a spoke out (its stop and the return after it) keeps the final return.
    const { tour: edited } = await api.editTour({
      id: tour.id,
      edits: [
        { kind: 'remove', index: 1 },
        { kind: 'remove', index: 1 },
      ],
    });
    expect(edited.stops.map((stop) => stop.ident)).toEqual([
      'G55',
      ...tour.stops.slice(3).map((stop) => stop.ident),
    ]);
    expect(edited.stops.at(-1)?.ident).toBe('G55');
  });

  it('surprises with a request that saves like any other', async () => {
    const { api } = await withLibrary();
    const result = api.surprise({
      aircraftClass: AircraftClassId.lightPiston,
      seed: 'surprise',
      plannedAt: '2027-06-15T06:00:00Z',
    });
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.provenance.kind).toBe(ProvenanceKind.calculated);
    expect(
      api.surprise({
        aircraftClass: AircraftClassId.lightPiston,
        seed: 'surprise',
        plannedAt: '2027-06-15T06:00:00Z',
      }).request,
    ).toEqual(result.request);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Surprise', request: result.request, rank: 1 }),
    );
    expect(tour.stops[0]?.ident).toBe(result.request.departure);
    expect(
      api.surprise({ aircraftClass: AircraftClassId.lightPiston, departure: 'NOPE' }).problem,
    ).toBe('unknown-departure');
  });

  it('offers a $100 hamburger that saves as a two-leg tour', async () => {
    const { api } = await withLibrary();
    const result = api.hamburger({
      departure: 'G55',
      aircraftClass: AircraftClassId.lightPiston,
      seed: 'lunch',
      plannedAt: '2027-06-15T06:00:00Z',
    });
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.provenance.kind).toBe(ProvenanceKind.calculated);
    expect(result.candidates.every((candidate) => candidate.legs.length === 2)).toBe(true);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Lunch', request: result.request, rank: 1 }),
    );
    expect(tour.stops.map((stop) => stop.ident)).toEqual([
      'G55',
      result.candidates[0]?.legs[0]?.to,
      'G55',
    ]);
  });

  it('writes Little Navmap plans and opens one leg there', async () => {
    const { api, library } = await withLibrary();
    const base = path.join(present(directory), 'Little Navmap Files', 'Flight Plans');
    const opened: string[] = [];
    const withLnm = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      littleNavmapFolder: async () => base,
      openPlan: (file) => void opened.push(file),
    });
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Grid loop', request: generated.request, rank: 1 }),
    );
    const result = await withLnm.exportLnmpln({ id: tour.id });
    expect(result.folder).toBe(path.join(base, 'grid-loop'));
    expect(result.files).toHaveLength(tour.legs.length);
    expect(path.basename(present(result.files[0]))).toMatch(/^grid-loop-01-G55-G\d\d\.lnmpln$/);
    const plan = parseLnmpln(await readFile(present(result.files[0]), 'utf8'));
    expect(plan.departure.ident).toBe('G55');

    // Little Navmap remembers the tour's own folder: no folder of the same name inside it.
    const remembered = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      littleNavmapFolder: async () => path.join(base, 'grid-loop', 'grid-loop'),
    });
    expect((await remembered.exportLnmpln({ id: tour.id })).folder).toBe(
      path.join(base, 'grid-loop'),
    );

    // The ground under a leg raises its cruising altitude; without an answer the plan is still made.
    const asked: string[] = [];
    const overHills = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      littleNavmapFolder: async () => base,
      legTerrain: async (leg) => {
        asked.push(`${leg.from.ident}-${leg.to.ident}`);
        if (asked.length > 1) throw new Error('offline');
        const highest = { alongNm: 1, elevationFeet: 9000 };
        return { distanceNm: 2, samples: [highest], highest };
      },
    });
    const hills = await overHills.exportLnmpln({ id: tour.id });
    const cruise = async (index: number, files: readonly string[]) =>
      parseLnmpln(await readFile(present(files[index]), 'utf8')).cruiseFeet ?? 0;
    expect(await cruise(0, hills.files)).toBeGreaterThanOrEqual(10_000);
    expect(await cruise(1, hills.files)).toBeLessThan(10_000);
    // The service is not asked again once it failed.
    expect(asked).toHaveLength(2);

    const { file } = await withLnm.openLegInLittleNavmap({ id: tour.id, leg: 1 });
    expect(opened).toEqual([file]);
    expect(path.basename(file)).toMatch(/^grid-loop-02-/);
    await expect(
      withLnm.openLegInLittleNavmap({ id: tour.id, leg: tour.legs.length }),
    ).rejects.toMatchObject({ code: ApiErrorCode.noSuchLeg });
    await expect(api.exportLnmpln({ id: tour.id })).rejects.toMatchObject({
      code: ApiErrorCode.noLittleNavmap,
    });
  });

  it('makes a tour of a folder of plans, and updates it from the folder again', async () => {
    const { library } = await withLibrary();
    const folder = path.join(present(directory), 'New folder');
    await mkdir(folder, { recursive: true });
    const point = (ident: string, lat: number, lon: number) =>
      `<Waypoint><Name>${ident} field</Name><Ident>${ident}</Ident><Type>AIRPORT</Type>` +
      `<Pos Lon="${lon}" Lat="${lat}" Alt="0"/></Waypoint>`;
    const plan = (...points: string[]) =>
      '<LittleNavmap><Flightplan><AircraftPerformance><Type>C172</Type>' +
      `</AircraftPerformance><Waypoints>${points.join('')}</Waypoints></Flightplan></LittleNavmap>`;
    const saved = async (name: string, text: string, day: string) => {
      const file = path.join(folder, name);
      await writeFile(file, text);
      const at = new Date(`${day}T12:00:00Z`);
      await utimes(file, at, at);
    };
    // Named against the order flown: the airports put them right (G65 first: no plan lands there).
    await saved('b.lnmpln', plan(point('G56', 49.5, 30.6), point('G66', 50, 30.6)), '2026-03-02');
    await saved('a.lnmpln', plan(point('G55', 49.5, 30), point('G56', 49.5, 30.6)), '2026-03-01');
    await saved('c.lnmpln', plan(point('G65', 50, 30), point('G55', 49.5, 30)), '2026-03-03');
    await writeFile(path.join(folder, 'readme.txt'), 'Round the grid.');
    await writeFile(path.join(folder, 'photo.jpg'), 'JFIF');
    const line = (date: string, line: number) => ({
      date,
      from: 'G55',
      to: 'G56',
      landings: 1,
      hours: 1,
      tailNumber: 'N1',
      aircraftType: 'C172',
      line,
    });
    // The first was flown long before the plan was saved: not this tour's.
    const logbook = [line('2025-01-01', 1), line('2026-03-01', 2)];
    const api = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
      logbookEntries: async () => logbook,
    });

    const preview = await api.previewPlanFolder({ folder });
    expect(preview.name).toBe('New folder');
    const [shown] = preview.tours;
    expect(shown?.suggestedName).toBe('G65 field – G66 field');
    expect(shown?.legs.map((leg) => `${leg.from}-${leg.to}`)).toEqual([
      'G65-G55',
      'G55-G56',
      'G56-G66',
    ]);
    expect(shown?.gaps).toEqual([]);
    expect(shown?.skipped).toEqual(['photo.jpg']);
    expect(shown?.description).toBe('Round the grid.');
    expect(shown?.aircraftClass).toBe(AircraftClassId.lightPiston);
    expect(shown?.flown).toEqual([{ leg: 1, date: '2026-03-01' }]);
    expect(shown?.existing).toBeNull();

    const [made] = (
      await api.importPlanFolder({ folder, tours: [{ folder: '', name: 'Grid round' }] })
    ).results;
    const tour = present(made?.tour);
    expect(tour.name).toBe('Grid round');
    expect(tour.description).toBe('Round the grid.');
    expect(tour.sourceFolder).toBe(folder);
    expect(tour.stops.map((stop) => stop.ident)).toEqual(['G65', 'G55', 'G56', 'G66']);
    expect(tour.progress.completedLegs).toEqual([1]);
    expect(tour.progress.startedAt).toBe('2026-03-01T00:00:00.000Z');
    expect(made?.flownLegs).toBe(1);

    // A leg more in the folder, not joining: the same tour, a positioning leg to it, the flown leg kept.
    await saved('d.lnmpln', plan(point('G55', 49.5, 30), point('G56', 49.5, 30.6)), '2026-03-04');
    const again = await api.previewPlanFolder({ folder });
    expect(again.tours[0]?.existing).toMatchObject({
      tourId: tour.id,
      sameFolder: true,
      legsFlown: 1,
    });
    const [updated] = (await api.importPlanFolder({ folder })).results;
    expect(updated?.updated).toBe(true);
    expect(updated?.tour.id).toBe(tour.id);
    expect(updated?.tour.name).toBe('Grid round');
    expect(updated?.tour.legs.map((leg) => leg.positioning === true)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(updated?.tour.progress.completedLegs).toEqual([1]);
    expect((await library.list()).tours).toHaveLength(1);
  });

  it('makes a tour of Little Navmap plans, joining them up', async () => {
    const { api } = await withLibrary();
    const point = (ident: string, type: string, lat: number, lon: number) =>
      `<Waypoint><Ident>${ident}</Ident><Type>${type}</Type><Pos Lon="${lon}" Lat="${lat}" Alt="0"/></Waypoint>`;
    const planText = (type: string, points: readonly string[]) =>
      `<LittleNavmap><Flightplan><Header><FlightplanType>${type}</FlightplanType>` +
      `<CruisingAlt>4500</CruisingAlt></Header><Waypoints>${points.join('')}</Waypoints>` +
      `</Flightplan></LittleNavmap>`;
    const { tour, warnings } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [
        {
          name: 'first.lnmpln',
          text: planText('VFR', [
            point('G55', 'AIRPORT', 49.5, 30),
            point('Bridge', 'USER', 49.6, 30.2),
            point('G56', 'AIRPORT', 49.5, 30.6),
          ]),
        },
        {
          name: 'second.lnmpln',
          text: planText('VFR', [
            point('g66', 'AIRPORT', 50, 30.6),
            point('G65', 'AIRPORT', 50, 30),
          ]),
        },
      ],
    });
    expect(tour.type).toBe(TourType.free);
    expect(tour.name).toBe('G55 – G65');
    expect(tour.version).toBe('1.0.0');
    expect(tour.author.source).toBe('import');
    expect(tour.rules.flightRules).toBe(FlightRules.vfr);
    expect(tour.stops.map((stop) => stop.ident)).toEqual(['G55', 'G56', 'G66', 'G65']);
    expect(warnings).toEqual([{ code: 'added-leg', ident: 'G66' }]);
    expect(tour.legs[0]?.waypoints).toEqual([
      { ident: 'Bridge', name: null, latitude: 49.6, longitude: 30.2, radiusNm: null },
    ]);
    expect(tour.legs[1]?.waypoints).toEqual([]);
    expect(tour.legs[0]?.distanceNm).toBeGreaterThan(0);

    await expect(
      api.importLnmpln({
        aircraftClass: AircraftClassId.lightPiston,
        plans: [{ name: 'odd.lnmpln', text: '<gpx/>' }],
      }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badPlan, message: /^odd\.lnmpln: / });
  });

  it('keeps a field X-Plane does not have where the plan puts it, with a warning', async () => {
    const { api } = await withLibrary();
    const point = (ident: string, lat: number, lon: number) =>
      `<Waypoint><Name>Strip ${ident}</Name><Ident>${ident}</Ident><Type>AIRPORT</Type>` +
      `<Pos Lon="${lon}" Lat="${lat}" Alt="0"/></Waypoint>`;
    const planText = (points: readonly string[]) =>
      `<LittleNavmap><Flightplan><Header><FlightplanType>VFR</FlightplanType>` +
      `<CruisingAlt>4500</CruisingAlt></Header><Waypoints>${points.join('')}</Waypoints>` +
      `</Flightplan></LittleNavmap>`;
    // ZZZZ is nowhere in X-Plane; X-Plane's G56 lies 40 NM from where the plan's G56 is.
    const { tour } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [
        { name: 'a.lnmpln', text: planText([point('G55', 49.5, 30), point('ZZZZ', 49.75, 30.3)]) },
        {
          name: 'b.lnmpln',
          text: planText([point('ZZZZ', 49.75, 30.3), point('G56', 48.8, 30.6)]),
        },
      ],
    });
    expect(tour.stops.map((stop) => [stop.ident, stop.notInXPlane ?? false])).toEqual([
      ['G55', false],
      ['ZZZZ', true],
      ['G56', true],
    ]);
    expect(tour.stops[1]).toMatchObject({ name: 'Strip ZZZZ', latitude: 49.75, longitude: 30.3 });
    expect(tour.stops[2]).toMatchObject({ latitude: 48.8, longitude: 30.6 });
    const missing = (warnings: readonly { code: string; ident?: string }[]) =>
      warnings.filter((warning) => warning.code === 'not-in-xplane').map((w) => w.ident);
    expect(missing(tour.warnings)).toEqual(['ZZZZ', 'G56']);

    // A note where an airport should be (an airborne start): the nearest field.
    const { tour: airborne } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [
        {
          name: 'c.lnmpln',
          text: planText([point('Airborne S', 49.6, 30.05), point('G56', 49.5, 30.6)]),
        },
      ],
    });
    expect(airborne.stops.map((stop) => [stop.ident, stop.notInXPlane ?? false])).toEqual([
      ['MIL1', false],
      ['G56', false],
    ]);

    // An edit routes the tour again: the fields stay where they were.
    const { tour: edited } = await api.editTour({
      id: tour.id,
      edits: [{ kind: 'add', index: 3, ident: 'G66' }],
    });
    expect(edited.stops.map((stop) => stop.ident)).toEqual(['G55', 'ZZZZ', 'G56', 'G66']);
    expect(edited.stops[2]).toMatchObject({ latitude: 48.8, notInXPlane: true });
    expect(missing(edited.warnings)).toEqual(['ZZZZ', 'G56']);

    // Through a package: the fields come back where they were, not to X-Plane's G56.
    const { bytes } = await api.exportPackage({ id: edited.id });
    await api.removeTour({ id: edited.id });
    const back = await api.importPackage(bytes);
    expect(back.warnings.map((warning) => warning.code)).not.toContain('airport-moved');
    expect(back.tour.stops[2]).toMatchObject({ ident: 'G56', latitude: 48.8, notInXPlane: true });
    expect(missing(back.tour.warnings)).toEqual(['ZZZZ', 'G56']);
  });

  it('makes a tour from X-Plane FMS and GPX files, finding GPX ends by position', async () => {
    const { api } = await withLibrary();
    const fms = [
      'I',
      '1100 Version',
      'CYCLE 2612',
      'ADEP G55',
      'ADES G56',
      'NUMENR 3',
      '1 G55 ADEP 300.000000 49.500000 30.000000',
      '28 BRIDGE DRCT 0.000000 49.600000 30.200000',
      '1 G56 ADES 300.000000 49.500000 30.600000',
    ].join('\n');
    // A track: its ends lie within a mile of G56 and G66, with no names.
    const gpx =
      '<?xml version="1.0"?><gpx version="1.1" creator="test"><trk><trkseg>' +
      '<trkpt lat="49.505" lon="30.6"/><trkpt lat="49.8" lon="30.6"/>' +
      '<trkpt lat="50.005" lon="30.6"/></trkseg></trk></gpx>';
    const { tour, warnings } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [
        { name: 'first.fms', text: fms },
        { name: 'second.gpx', text: gpx },
      ],
    });
    expect(tour.stops.map((stop) => stop.ident)).toEqual(['G55', 'G56', 'G66']);
    expect(warnings).toEqual([]);
    expect(tour.legs[0]?.waypoints).toEqual([
      { ident: 'BRIDGE', name: null, latitude: 49.6, longitude: 30.2, radiusNm: null },
    ]);
    expect(tour.legs[1]?.waypoints).toEqual([]);

    const nowhere = '<gpx><rte><rtept lat="10" lon="10"/><rtept lat="10.1" lon="10"/></rte></gpx>';
    await expect(
      api.importLnmpln({
        aircraftClass: AircraftClassId.lightPiston,
        plans: [{ name: 'far.gpx', text: nowhere }],
      }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badPlan, message: /^far\.gpx: no airport/ });
  });

  it('makes a tour of one MSFS plan, cut at its airports when asked', async () => {
    const { api } = await withLibrary();
    const waypoint = (id: string, type: string, position: string | null) =>
      `<ATCWaypoint id="${id}"><ATCWaypointType>${type}</ATCWaypointType>` +
      (position === null ? '' : `<WorldPosition>${position}</WorldPosition>`) +
      `<ICAO><ICAOIdent>${id}</ICAOIdent></ICAO></ATCWaypoint>`;
    // G56 has no position, as MSFS 2024 saves it: it is found by its ident.
    const pln =
      '<SimBase.Document><FlightPlan.FlightPlan><FPType>VFR</FPType>' +
      waypoint('G55', 'Airport', 'N49° 30\' 0.00",E30° 0\' 0.00",+000300.00') +
      waypoint('BRIDGE', 'User', 'N49° 36\' 0.00",E30° 12\' 0.00",+000000.00') +
      waypoint('G56', 'Airport', null) +
      waypoint('G66', 'Airport', 'N50° 0\' 0.00",E30° 36\' 0.00",+000300.00') +
      '</FlightPlan.FlightPlan></SimBase.Document>';
    const split = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [{ name: 'Grand tour.pln', text: pln }],
      splitAtAirports: true,
    });
    expect(split.tour.name).toBe('Grand tour');
    expect(split.tour.stops.map((stop) => stop.ident)).toEqual(['G55', 'G56', 'G66']);
    expect(split.tour.legs[0]?.waypoints.map((point) => point.ident)).toEqual(['BRIDGE']);
    expect(split.warnings).toEqual([]);

    const whole = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [{ name: 'one.pln', text: pln }],
    });
    expect(whole.tour.stops.map((stop) => stop.ident)).toEqual(['G55', 'G66']);
  });

  it('keeps where an imported tour came from, and names its author', async () => {
    const { api } = await withLibrary();
    const origin = {
      site: 'example.org',
      url: 'https://example.org/tours/1',
      title: 'Grid tour',
      author: 'Someone',
      authorUrl: 'https://example.org/someone',
      license: 'CC BY 4.0',
      version: '1.2',
      retrievedAt: '2026-12-09T00:00:00Z',
    };
    const fms = [
      'I',
      '1100 Version',
      'CYCLE 2612',
      'ADEP G55',
      'ADES G56',
      'NUMENR 2',
      '1 G55 ADEP 300.000000 49.500000 30.000000',
      '1 G56 ADES 300.000000 49.500000 30.600000',
    ].join('\n');
    const { tour } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [{ name: 'leg.fms', text: fms }],
      origin,
    });
    expect(tour.origin).toEqual(origin);
    expect(tour.author).toEqual({ name: 'Someone', source: 'import' });
    expect((await api.getTour({ id: tour.id })).tour.origin).toEqual(origin);
  });

  it('looks for a tour picture once, keeps it, and finds another on request', async () => {
    const { library } = await withLibrary();
    const asked: (readonly string[])[] = [];
    const picture = (title: string) => ({
      imageUrl: `https://upload.wikimedia.org/${title}`,
      pageUrl: `https://commons.wikimedia.org/wiki/File:${title}`,
      title,
      author: 'Ann',
      license: 'CC0',
      licenseUrl: null,
      near: 'G55',
      retrievedAt: now.toISOString(),
    });
    const api = new TourApi({
      airports: source,
      tours: library,
      findPicture: async (places, avoid) => {
        asked.push(avoid);
        expect(places[0]?.ident).toBe('G55');
        return avoid.length === 0 ? picture('a.jpg') : picture('b.jpg');
      },
    });
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Pictured', request: generated.request, rank: 1 }),
    );
    expect(tour.picture).toBeUndefined();
    expect((await api.findTourPicture({ id: tour.id })).tour.picture?.title).toBe('a.jpg');
    // Kept: not looked for again.
    await api.findTourPicture({ id: tour.id });
    expect(asked).toHaveLength(1);
    expect((await api.getTour({ id: tour.id })).tour.picture?.title).toBe('a.jpg');
    const again = await api.findTourPicture({ id: tour.id, again: true });
    expect(asked[1]).toEqual(['a.jpg']);
    expect(again.tour.picture?.title).toBe('b.jpg');
  });

  it('writes only the picture: an edit made while Wikimedia answered is kept', async () => {
    const { library } = await withLibrary();
    let id = '';
    const api: TourApi = new TourApi({
      airports: source,
      tours: library,
      findPicture: async () => {
        // The pilot renames the tour while the lookup waits on the network.
        await api.updateTour({ id, name: 'Renamed meanwhile' });
        return null;
      },
    });
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Before', request: generated.request, rank: 1 }),
    );
    id = tour.id;
    const found = await api.findTourPicture({ id });
    expect(found.tour.name).toBe('Renamed meanwhile');
    expect(found.tour.picture).toBeNull();
    expect((await api.getTour({ id })).tour.name).toBe('Renamed meanwhile');
  });

  it('leaves the picture to a later look when Wikimedia does not answer', async () => {
    const { library } = await withLibrary();
    let calls = 0;
    const api = new TourApi({
      airports: source,
      tours: library,
      findPicture: async () => {
        calls += 1;
        if (calls === 1) throw new Error('429 from en.wikipedia.org');
        return null;
      },
    });
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Busy', request: generated.request, rank: 1 }),
    );
    // A refused lookup is not "no photo": nothing is saved and the next look asks again.
    expect((await api.findTourPicture({ id: tour.id })).tour.picture).toBeUndefined();
    expect((await api.getTour({ id: tour.id })).tour.picture).toBeUndefined();
    expect((await api.findTourPicture({ id: tour.id })).tour.picture).toBeNull();
    expect(calls).toBe(2);
  });

  it('keeps a cover image: set, read, copied, packed, imported, removed', async () => {
    const { api, library } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Covered', request: generated.request, rank: 1 }),
    );
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    await expect(
      api.setCover({ id: tour.id, bytes: new TextEncoder().encode('<svg onload=alert(1)>') }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badCover });
    await expect(api.readCover({ id: tour.id })).rejects.toMatchObject({
      code: ApiErrorCode.noCover,
    });

    const { tour: covered } = await api.setCover({ id: tour.id, bytes: png });
    expect(covered.cover).toMatchObject({ mediaType: 'image/png', credit: '' });
    expect(covered.cover?.version).toMatch(/^[0-9a-f]{16}$/);
    const { tour: credited } = await api.updateTour({ id: tour.id, coverCredit: 'Photo: me' });
    expect(credited.cover?.credit).toBe('Photo: me');
    expect((await api.readCover({ id: tour.id })).bytes).toEqual(png);
    expect((await api.listTours({ query: 'covered' })).tours[0]?.cover?.mediaType).toBe(
      'image/png',
    );

    const { tour: copy } = await api.copyTour({ id: tour.id });
    expect((await api.readCover({ id: copy.id })).bytes).toEqual(png);

    const { bytes } = await api.exportPackage({ id: tour.id });
    expect(readPackage(bytes).media['media/cover.png']).toEqual(png);
    const imported = await api.importPackage(bytes);
    expect(imported.tour.cover?.credit).toBe('Photo: me');
    expect((await api.readCover({ id: imported.tour.id })).bytes).toEqual(png);

    // A package that names a cover it does not carry gives none.
    const bare = await api.importPackage(
      writePackage(
        { ...credited, id: '00000000-0000-4000-8000-000000000002' },
        { now, cycleAt: now },
      ),
    );
    expect(bare.tour.cover).toBeNull();

    const { tour: plain } = await api.removeCover({ id: tour.id });
    expect(plain.cover).toBeNull();
    expect(await library.readCover(tour.id, 'image/png')).toBeUndefined();
  });

  it('imports a package: new, newer version, or a copy, with warnings', async () => {
    const { api } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Shared', request: generated.request, rank: 1 }),
    );
    const { bytes } = await api.exportPackage({ id: tour.id });
    expect(readPackage(bytes).tour.id).toBe(tour.id);

    const again = await api.importPackage(bytes);
    expect(again.action).toBe('copied');
    expect(again.tour.id).not.toBe(tour.id);
    expect(again.warnings.map((warning) => warning.code)).toContain('no-scenery');

    const newer = { ...tour, version: '1.1.0', name: 'Shared, revised' };
    const replaced = await api.importPackage(writePackage(newer, { now, cycleAt: now }));
    expect(replaced.action).toBe('replaced');
    expect((await api.getTour({ id: tour.id })).tour.name).toBe('Shared, revised');

    const elsewhere = {
      ...tour,
      id: '00000000-0000-4000-8000-000000000001',
      stops: tour.stops.map((stop, index) => (index === 1 ? { ...stop, ident: 'GONE' } : stop)),
      legs: tour.legs.map((leg, index) =>
        index === 0 ? { ...leg, to: 'GONE' } : index === 1 ? { ...leg, from: 'GONE' } : leg,
      ),
    };
    const unresolved = await api.importPackage(writePackage(elsewhere, { now, cycleAt: now }));
    expect(unresolved.action).toBe('created');
    expect(unresolved.warnings).toEqual(
      expect.arrayContaining([
        { code: 'unresolved-airport', ident: 'GONE' },
        { code: 'not-recalculated' },
      ]),
    );
  });

  it('offers no saving without a tour store', async () => {
    const api = new TourApi({ airports: source });
    await expect(
      api.saveTour({ name: 'x', rank: 1 } as Parameters<TourApi['saveTour']>[0]),
    ).rejects.toMatchObject({ code: ApiErrorCode.noTourStore });
  });
});

describe('grand tours', () => {
  async function withGrandTours(visited: readonly string[] = []) {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-grand-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    let tick = 0;
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      visited: async () => visited,
      now: () => new Date(now.getTime() + (tick += 1) * 1000),
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    return { api, library };
  }
  it("keeps an author's whole route as a grand tour, never planned again", async () => {
    const { api } = await withGrandTours();
    const generated = api.generateCandidates(loopRequest);
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Round the world', request: generated.request, rank: 1 }),
    );
    const { grandTour } = await api.createAuthoredGrandTour({
      name: 'Round the world',
      tourIds: [tour.id],
      source: 'Round the world — Pilot, flightsim.to',
      url: 'https://flightsim.to/file/1/round-the-world',
    });
    expect(grandTour.stages).toEqual([
      { number: 1, tourId: tour.id, idents: tour.stops.map((stop) => stop.ident) },
    ]);
    expect(grandTour.authored?.source).toBe('Round the world — Pilot, flightsim.to');
    expect((await api.listGrandTours()).grandTours[0]?.authored).toBe(
      'Round the world — Pilot, flightsim.to',
    );
    // The list carries the stage tours' route and figures, for the card.
    expect((await api.listGrandTours()).grandTours[0]).toMatchObject({
      route: tour.stops.map((stop) => stop.ident),
      legs: tour.legs.length,
      legsFlown: 0,
      stagesDone: 0,
      aircraftClass: tour.aircraft.classId,
    });
    await expect(api.replanGrandTour({ id: grandTour.id })).rejects.toMatchObject({
      code: ApiErrorCode.badGrandTour,
    });
    await expect(
      api.createAuthoredGrandTour({ name: 'None', tourIds: [], source: 'x' }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badGrandTour });
  });

  const request = {
    countries: ['ua'],
    regions: [],
    aircraftClass: AircraftClassId.lightPiston,
    start: 'g00',
    returnHome: false,
    stageLegs: 10,
    skipVisited: true,
    onlyInstalledScenery: false,
    allowClosed: false,
    allowMilitary: false,
  };

  it('previews, then saves every part as a tour', async () => {
    const { api, library } = await withGrandTours(['G11']);
    const preview = await api.previewGrandTour(request);
    // 100 fields, the start and the visited one left out, the military one not usable.
    expect(preview.area).toHaveLength(99);
    expect(preview.targets).toHaveLength(98);
    expect(preview.skippedVisited).toBe(1);
    expect(preview.stages).toHaveLength(10);
    expect(preview.request.start).toBe('G00');
    expect((await library.list()).tours).toHaveLength(0);

    const view = await api.createGrandTour({ ...request, name: 'Every field' });
    expect(view.grandTour.stages).toHaveLength(10);
    expect(view.counts).toMatchObject({ total: 99, visited: 1 });
    expect(view.currentStage).toBe(1);
    const tours = (await library.list()).tours;
    expect(tours).toHaveLength(10);
    const first = present(await library.get(present(view.grandTour.stages[0]).tourId));
    expect(first.name).toBe('Every field 01/10');
    expect(first.tags).toEqual(['Every field']);
    expect(first.stops.map((stop) => stop.ident)).toEqual(view.grandTour.stages[0]?.idents);
    expect((await api.listGrandTours()).grandTours).toEqual([
      expect.objectContaining({ name: 'Every field', targets: 99, stages: 10 }),
    ]);
    expect((await api.getGrandTour({ id: view.grandTour.id })).counts.planned).toBeGreaterThan(0);
  });

  it('keeps "clear customs" in the request and in every part\'s rules', async () => {
    const { api, library } = await withGrandTours();
    const preview = await api.previewGrandTour({ ...request, clearCustoms: true });
    expect(preview.request.clearCustoms).toBe(true);
    // One country: no border, nothing put in.
    expect(preview.customsStops).toBe(0);
    const view = await api.createGrandTour({ ...request, clearCustoms: true });
    expect(view.grandTour.request.clearCustoms).toBe(true);
    const first = present(await library.get(present(view.grandTour.stages[0]).tourId));
    expect(first.rules.customs).toBe(true);
  });

  it('re-plans the parts not started and keeps the ones being flown', async () => {
    const { api, library } = await withGrandTours();
    const view = await api.createGrandTour(request);
    const [first, second] = view.grandTour.stages;
    const firstTour = present(await library.get(present(first).tourId));
    await library.update({
      ...firstTour,
      progress: {
        ...firstTour.progress,
        status: 'in-progress',
        completedLegs: [0, 1],
      },
    });
    const replanned = await api.replanGrandTour({ id: view.grandTour.id });
    expect(replanned.grandTour.replans).toBe(1);
    expect(replanned.grandTour.stages[0]).toEqual(first);
    // The second part was not started: its tour went to the trash.
    expect(await library.get(present(second).tourId)).toBeUndefined();
    expect(replanned.grandTour.stages[1]?.idents[0]).toBe(present(first).idents.at(-1));
    const newAirports = replanned.grandTour.stages
      .slice(1)
      .flatMap((stage) => stage.idents.slice(1));
    for (const ident of present(first).idents) expect(newAirports).not.toContain(ident);
    // Two legs flown: two targets (the start is not one).
    expect(replanned.counts.visited).toBe(2);

    await api.removeGrandTour({ id: view.grandTour.id });
    expect((await api.listGrandTours()).grandTours).toEqual([]);
    await expect(api.getGrandTour({ id: view.grandTour.id })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchGrandTour,
    });
    // Its parts stay in the library.
    expect(await library.get(present(first).tourId)).toBeDefined();
  });

  it('keeps how the parts are cut, and older grand tours cut every N legs', async () => {
    const { api } = await withGrandTours();
    const byHours = await api.createGrandTour({
      ...request,
      stageBy: GrandStageBy.hours,
      stageHours: 1,
    });
    expect(byHours.grandTour.request).toMatchObject({ stageBy: 'hours', stageHours: 1 });
    const reloaded = await api.getGrandTour({ id: byHours.grandTour.id });
    expect(reloaded.grandTour.request.stageBy).toBe(GrandStageBy.hours);
    expect(byHours.grandTour.stages.length).toBeGreaterThan(10);

    const legacy = await api.createGrandTour(request);
    expect(legacy.grandTour.request).not.toHaveProperty('stageBy');
  });

  it('exports the whole grand tour as one package and imports it, a copy when it is there', async () => {
    const { api, library } = await withGrandTours();
    const view = await api.createGrandTour({ ...request, name: 'Every field' });
    const { name, bytes } = await api.exportGrandTourPackage({ id: view.grandTour.id });
    expect(name).toBe('every-field.xtour');
    await expect(api.importPackage(bytes)).rejects.toMatchObject({ code: 'missing-file' });

    const copy = await api.importGrandTourPackage(bytes);
    expect(copy.action).toBe('copied');
    expect(copy.view.grandTour.id).not.toBe(view.grandTour.id);
    expect(copy.stages).toHaveLength(view.grandTour.stages.length);
    const copiedIds = copy.view.grandTour.stages.map((stage) => stage.tourId);
    for (const id of copiedIds) expect(await library.get(id)).toBeDefined();
    expect(copiedIds).not.toEqual(view.grandTour.stages.map((stage) => stage.tourId));
    expect(copy.view.grandTour.stages.map((stage) => stage.idents)).toEqual(
      view.grandTour.stages.map((stage) => stage.idents),
    );

    const first = directory;
    const fresh = await withGrandTours();
    if (first) await rm(first, { recursive: true, force: true });
    const created = await fresh.api.importGrandTourPackage(bytes);
    expect(created.action).toBe('created');
    expect(created.view.grandTour.id).toBe(view.grandTour.id);
    expect(created.view.grandTour.stages).toEqual(view.grandTour.stages);
    expect((await fresh.api.listGrandTours()).grandTours).toHaveLength(1);
  });

  it('takes an area drawn on the map, with or without countries', async () => {
    const { api } = await withGrandTours();
    // Around the first two columns (longitude 27 and 27.6) of the grid.
    const polygon: [number, number][] = [
      [26.8, 46.8],
      [27.8, 46.8],
      [27.8, 52],
      [26.8, 52],
    ];
    const drawn = await api.createGrandTour({ ...request, countries: [], polygon });
    expect(drawn.grandTour.name).toBe('Grand tour');
    expect(drawn.grandTour.request.polygon).toEqual(polygon);
    for (const target of drawn.targets) expect(target.longitude).toBeLessThan(27.8);
    expect(drawn.counts.total).toBe(19);
    await expect(api.previewGrandTour({ ...request, countries: [] })).rejects.toMatchObject({
      code: ApiErrorCode.badGrandTour,
    });
  });

  it('takes every built-in example as a request', () => {
    for (const example of GrandTourExamples) {
      expect(GrandTourRequestInput.safeParse(example.request).success).toBe(true);
    }
  });

  it('refuses an unknown start and an area without airports', async () => {
    const { api } = await withGrandTours();
    await expect(api.previewGrandTour({ ...request, start: 'NONE' })).rejects.toMatchObject({
      code: ApiErrorCode.notFound,
    });
    await expect(api.createGrandTour({ ...request, countries: ['PL'] })).rejects.toMatchObject({
      code: ApiErrorCode.badGrandTour,
    });
  });
});

describe('tour series', () => {
  async function withSeries(visited: readonly string[] = []) {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-series-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    let tick = 0;
    const api = new TourApi({
      airports: source,
      tours: library,
      series: new SeriesLibrary(path.join(directory, 'series')),
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      visited: async () => visited,
      now: () => new Date(now.getTime() + (tick += 1) * 1000),
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 300).padStart(12, '0')}`,
    });
    return { api, library };
  }
  const input = PreviewSeriesInput.parse({
    name: 'Field loops',
    aircraftClass: AircraftClassId.lightPiston,
    topology: 'radial-loop',
    stops: 3,
    countries: ['UA'],
    seed: 'fields',
    count: 4,
  });

  it('previews, then saves the chosen tours and the series', async () => {
    const { api, library } = await withSeries();
    const preview = await api.previewSeries(input);
    expect(preview.entries).toHaveLength(4);
    expect(preview.entries.every((entry) => entry.candidate !== null)).toBe(true);
    expect(typeof preview.template.seed).toBe('number');
    expect((await library.list()).tours).toHaveLength(0);

    const view = await api.createSeries({
      template: preview.template,
      count: 4,
      indexes: [0, 2, 3],
    });
    expect(view.series.tours.map((tour) => tour.index)).toEqual([0, 2, 3]);
    expect(view.series.planned).toBe(4);
    const first = present(await library.get(present(view.tours[0]).tourId));
    expect(first.name).toBe('Field loops 01');
    expect(first.tags).toEqual(['Field loops']);
    expect(first.stops.map((stop) => stop.ident)).toEqual(
      preview.entries[0]?.candidate?.airports.map((airport) => airport.ident),
    );
    expect(view.tours[1]?.name).toBe('Field loops 03');
    expect((await api.listSeries()).series).toEqual([
      expect.objectContaining({ name: 'Field loops', tours: 3, countries: ['UA'] }),
    ]);
  });

  it('makes more tours later, numbered on, without stops of the earlier ones', async () => {
    const { api } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0] });
    const more = await api.moreSeries({ id: view.series.id, count: 2 });
    expect(more.entries.map((entry) => entry.index)).toEqual([4, 5]);
    const earlier = new Set(
      preview.entries.flatMap(
        (entry) => entry.candidate?.airports.slice(1, -1).map((a) => a.ident) ?? [],
      ),
    );
    for (const entry of more.entries) {
      for (const airport of entry.candidate?.airports.slice(1, -1) ?? []) {
        expect(earlier.has(airport.ident)).toBe(false);
      }
    }
    const added = await api.addToSeries({ id: view.series.id, count: 2, indexes: [5] });
    expect(added.series.planned).toBe(6);
    expect(added.tours.map((tour) => tour.name)).toEqual(['Field loops 01', 'Field loops 06']);

    // The series is a grand tour: its kept tours are the parts.
    const grand = (await api.listGrandTours()).grandTours;
    expect(grand).toEqual([
      expect.objectContaining({ name: 'Field loops', series: view.series.id, stages: 2 }),
    ]);
    const grandView = await api.getGrandTour({ id: present(grand[0]).id });
    expect(grandView.grandTour.stages.map((stage) => stage.tourId)).toEqual(
      added.tours.map((tour) => tour.tourId),
    );
    await expect(api.replanGrandTour({ id: present(grand[0]).id })).rejects.toMatchObject({
      code: ApiErrorCode.badGrandTour,
    });

    await api.removeSeries({ id: view.series.id });
    expect((await api.listSeries()).series).toEqual([]);
    expect((await api.listGrandTours()).grandTours).toEqual([]);
    await expect(api.getSeries({ id: view.series.id })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchSeries,
    });
  });

  it('removes the series with its grand tour; the tours stay', async () => {
    const { api, library } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0] });
    const grand = present((await api.listGrandTours()).grandTours[0]);
    await api.removeGrandTour({ id: grand.id });
    expect((await api.listSeries()).series).toEqual([]);
    expect(await library.get(present(view.tours[0]).tourId)).toBeDefined();
  });

  it('labels its tours not reviewed until the author marks them', async () => {
    const { api, library } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0, 1] });
    const id = present(view.tours[0]).tourId;
    expect(present(await library.get(id)).reviewed).toBe(false);
    expect(view.tours.every((tour) => !tour.reviewed)).toBe(true);
    expect((await library.list()).tours.every((tour) => tour.reviewed === false)).toBe(true);
    expect((await api.checkTour({ id })).findings.map((finding) => finding.code)).toContain(
      'not-reviewed',
    );
    const reviewed = await api.updateTour(UpdateTourInput.parse({ id, reviewed: true }));
    expect(reviewed.tour.reviewed).toBe(true);
    expect((await api.getSeries({ id: view.series.id })).tours[0]?.reviewed).toBe(true);
  });

  it('gives every tour, and the ones made later, the rules of one tour', async () => {
    const { api, library } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0, 1] });
    const [first, second] = view.tours.map((tour) => tour.tourId);
    const source = present(await library.get(present(first)));
    const rules = { ...source.rules, legOrder: 'any-order' as const };
    await library.update({ ...source, rules });
    const applied = await api.applySeriesRules({ id: view.series.id, tourId: present(first) });
    expect(applied.series.template.rules).toEqual(rules);
    expect(present(await library.get(present(second))).rules).toEqual(rules);
    const added = await api.addToSeries({ id: view.series.id, count: 1, indexes: [4] });
    const later = present(await library.get(present(added.tours.at(-1)).tourId));
    expect(later.rules).toEqual(rules);
    await expect(
      api.applySeriesRules({ id: view.series.id, tourId: '00000000-0000-4000-8000-000000000000' }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badSeries });
  });

  it('takes every series preset as a template', () => {
    for (const preset of SeriesPresets) {
      expect(PreviewSeriesInput.safeParse({ ...preset.template, count: 2 }).success).toBe(true);
    }
  });

  it("gives every leg the rules of one leg, each leg's route string kept", async () => {
    const { api, library } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0, 1] });
    const first = present(view.tours[0]).tourId;
    const second = present(view.tours[1]).tourId;
    const source = present(await library.get(present(first)));
    const shared = { maxTouchdownFpm: 300, altitudeBand: { minFeet: 1000, maxFeet: 3000 } };
    await library.update({
      ...source,
      legs: source.legs.map((leg, index) =>
        index === 0 ? { ...leg, rules: { ...shared, routeString: 'DCT' } } : leg,
      ),
    });
    const other = present(await library.get(present(second)));
    await library.update({
      ...other,
      legs: other.legs.map((leg, index) =>
        index === 1 ? { ...leg, rules: { routeString: 'OWN' } } : leg,
      ),
    });

    const applied = await api.applySeriesRules({ id: view.series.id, tourId: first, leg: 0 });
    expect(applied.series.template.legRules).toEqual(shared);
    const ruled = present(await library.get(present(second)));
    expect(ruled.legs.map((leg) => leg.rules)).toEqual(
      ruled.legs.map((_, index) => (index === 1 ? { ...shared, routeString: 'OWN' } : shared)),
    );
    expect(present(await library.get(first)).legs[0]?.rules).toEqual({
      ...shared,
      routeString: 'DCT',
    });
    const added = await api.addToSeries({ id: view.series.id, count: 1, indexes: [4] });
    const later = present(await library.get(present(added.tours.at(-1)).tourId));
    expect(later.legs.every((leg) => leg.rules?.maxTouchdownFpm === 300)).toBe(true);
    await expect(
      api.applySeriesRules({ id: view.series.id, tourId: first, leg: 99 }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badSeries });
  });

  it('exports every tour as a catalog holds it, with the pull request text', async () => {
    const { api } = await withSeries();
    const preview = await api.previewSeries(input);
    const view = await api.createSeries({ template: preview.template, count: 4, indexes: [0, 2] });
    const { name, bytes } = await api.exportSeriesPackage({ id: view.series.id });
    expect(name).toBe('field-loops.zip');
    const files = unzipSync(bytes);
    expect(Object.keys(files).sort()).toEqual([
      'SERIES.md',
      'tours/field-loops-01.xtour',
      'tours/field-loops-03.xtour',
    ]);
    expect(readPackage(present(files['tours/field-loops-03.xtour'])).tour.name).toBe(
      'Field loops 03',
    );
    expect(strFromU8(present(files['SERIES.md']))).toContain('## Series: Field loops (2 tours)');
  });

  it('refuses a template without an area, unknown airports and indexes not previewed', async () => {
    const { api } = await withSeries();
    await expect(api.previewSeries({ ...input, countries: [] })).rejects.toMatchObject({
      code: ApiErrorCode.badSeries,
    });
    await expect(api.previewSeries({ ...input, departures: ['NONE'] })).rejects.toMatchObject({
      code: ApiErrorCode.notFound,
    });
    const preview = await api.previewSeries(input);
    await expect(
      api.createSeries({ template: preview.template, count: 4, indexes: [7] }),
    ).rejects.toMatchObject({ code: ApiErrorCode.badSeries });
  });
});

describe('IFR routes', () => {
  it('plans the legs from navdata, keeps them in the library, and clears them', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    await library.create(sampleTour());
    const api = new TourApi({ airports: source, tours: library, navdata: testNavdata() });
    const { tour } = await api.planIfrRoutes({ id: sampleTour().id });
    expect(tour.legs[0]?.ifr?.cycle).toBe('2612');
    expect((await library.get(tour.id))?.legs[0]?.ifr).toEqual(tour.legs[0]?.ifr);
    await expect(api.planIfrRoutes({ id: tour.id, legs: [3] })).rejects.toMatchObject({
      code: ApiErrorCode.badEdit,
    });
    const cleared = await api.clearIfrRoutes({ id: tour.id });
    expect(cleared.tour.legs[0]).not.toHaveProperty('ifr');
    const without = new TourApi({ airports: source, tours: library });
    await expect(without.planIfrRoutes({ id: tour.id })).rejects.toMatchObject({
      code: ApiErrorCode.noNavdata,
    });
  });

  it('keeps the award of a finished tour, also after the tour is deleted', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const awards = new AwardLibrary(directory);
    const finished = sampleTour();
    await library.create({
      ...finished,
      progress: {
        status: TourStatus.completed,
        completedLegs: finished.legs.map((_, index) => index),
        legs: [],
        startedAt: '2027-06-14T08:00:00.000Z',
        completedAt: '2027-06-15T10:00:00.000Z',
      },
    });
    const api = new TourApi({ airports: source, tours: library, awards });
    const listed = await api.listAwards();
    expect(listed.awards.map((award) => award.tourId)).toEqual([finished.id]);
    expect(listed.awards[0]?.evidence.selfReported).toBe(finished.legs.length);
    await api.removeTour({ id: finished.id });
    expect((await api.listAwards()).awards).toHaveLength(1);
    expect(await awards.list()).toHaveLength(1);
  });

  it('works out the badges, sums up the past once and tells each new level once', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const grass = {
      kind: 'land',
      elevationFeet: 500,
      isoCountry: 'UA',
      isoRegion: 'UA-46',
      airportType: 'small_airport',
      longestRunwayMeters: 700,
      installedScenery: false,
      runways: [{ kind: 'land', surface: 'grass', lengthMeters: 700 }],
    };
    const airports: AirportSource = {
      ...source,
      airport: (ident) =>
        ({ ...grass, ident, latitude: 49, longitude: 24 }) as unknown as AirportDetail,
    };
    const entries = [
      {
        date: '2026-03-07',
        from: 'AAAA',
        to: 'BBBB',
        landings: 1,
        hours: 1,
        tailNumber: '',
        aircraftType: '',
        line: 1,
      },
    ];
    const history = { entries, flights: [], record: async () => undefined };
    const store = new BadgeStore(directory);
    const api = new TourApi({ airports, badges: store, flightHistory: async () => history });
    const first = await api.listBadges();
    expect(first.alreadyHad).toBeGreaterThan(0);
    expect(first.fresh).toEqual([]);
    expect(first.badges.find((badge) => badge.id === 'grass-roots')?.level).toBe(1);
    expect(first.badges.some((badge) => badge.hidden)).toBe(false);
    expect(first.hiddenLeft).toBeGreaterThan(0);
    // Still the summary until the UI has shown it.
    expect((await api.listBadges()).alreadyHad).toBe(first.alreadyHad);
    await api.markBadgesSeen({
      keys: first.badges.flatMap((badge) =>
        badge.earned.map((level) => `${badge.id}:${level.level}`),
      ),
    });
    // Back the same day: a $100 hamburger.
    entries.push({ ...present(entries[0]), from: 'BBBB', to: 'AAAA', line: 2 });
    const second = await api.listBadges();
    expect(second.alreadyHad).toBeNull();
    expect(second.fresh).toEqual([{ id: 'hamburger', level: 1 }]);
    await api.markBadgesSeen({ keys: second.fresh.map((level) => `${level.id}:${level.level}`) });
    expect((await api.listBadges()).fresh).toEqual([]);
  });

  it("plans IFR routes by the airports' METAR wind when asked", async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    await library.create(sampleTour());
    let asked = 0;
    const api = new TourApi({
      airports: source,
      tours: library,
      navdata: testNavdata(),
      metars: async () => {
        asked += 1;
        return {};
      },
    });
    const { tour } = await api.planIfrRoutes({ id: sampleTour().id, byWind: true });
    expect(asked).toBe(1);
    // No report for these airports: the route says so, runways by the shortest way.
    expect(tour.legs[0]?.ifr?.wind).toEqual({ departure: null, arrival: null });
    const plain = await api.planIfrRoutes({ id: sampleTour().id });
    expect(plain.tour.legs[0]?.ifr).not.toHaveProperty('wind');
    const offline = new TourApi({ airports: source, tours: library, navdata: testNavdata() });
    await expect(offline.planIfrRoutes({ id: tour.id, byWind: true })).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  it('keeps the route of a leg whose airports stay when the tour is worked out again', async () => {
    const { api, library } = await withLibrary();
    const generated = api.generateCandidates(loopRequest);
    const saved = await api.saveTour(
      SaveTourInput.parse({ name: 'Grid loop', request: generated.request, rank: 1 }),
    );
    const routed = new TourApi({
      airports: source,
      tours: library,
      navdata: testNavdata(),
    });
    const { tour } = await routed.planIfrRoutes({ id: saved.tour.id });
    expect(tour.legs.every((leg) => leg.ifr !== undefined)).toBe(true);
    const later = await routed.updateTour({ id: tour.id, plannedAt: '2027-06-16T06:00:00Z' });
    expect(later.tour.legs.map((leg) => leg.ifr)).toEqual(tour.legs.map((leg) => leg.ifr));
  });
});

describe('clear customs at the border', () => {
  const borderPool: GeneratorAirport[] = [
    { ...field('PL-0001', 49.68, 21.75), isoCountry: 'PL' },
    { ...field('EPRZ', 50.11, 22.02), isoCountry: 'PL' },
    field('UKLL', 49.81, 23.96),
    field('UA-0001', 49.3, 25.2),
  ];
  const borderSource: AirportSource = {
    ...source,
    airport: (ident) =>
      borderPool.some((airport) => airport.ident === ident)
        ? ({ ident } as AirportDetail)
        : undefined,
    generatorPool: () => borderPool,
  };

  it('saves the customs stops and rule, and works them out again when the rule changes', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const api = new TourApi({
      airports: borderSource,
      tours: new TourLibrary(path.join(directory, 'tours'), 'test'),
      now: () => now,
      newId: () => '00000000-0000-4000-8000-000000000999',
    });
    const generated = api.generateCandidates(
      GenerateCandidatesInput.parse({
        topology: RouteTopology.pointToPoint,
        departure: 'PL-0001',
        destination: 'UA-0001',
        stops: 0,
        aircraftClass: AircraftClassId.lightPiston,
        clearCustoms: true,
        seed: 1,
        plannedAt: '2027-06-15T06:00:00Z',
      }),
    );
    const { tour } = await api.saveTour(
      SaveTourInput.parse({ name: 'Customs', request: generated.request, rank: 1 }),
    );
    expect(tour.rules.customs).toBe(true);
    expect(tour.stops.map((stop) => [stop.ident, stop.classification])).toEqual([
      ['PL-0001', null],
      ['EPRZ', 'customs'],
      ['UKLL', 'customs'],
      ['UA-0001', null],
    ]);

    const { tour: direct } = await api.editTour({
      id: tour.id,
      edits: [
        { kind: 'remove', index: 1 },
        { kind: 'remove', index: 1 },
      ],
    });
    expect(direct.warnings.filter((warning) => warning.code === 'customs-missing')).toEqual([
      { code: 'customs-missing', leg: 0, ident: 'PL-0001' },
      { code: 'customs-missing', leg: 0, ident: 'UA-0001' },
    ]);
    const off: Record<string, unknown> = { ...direct.rules };
    delete off.customs;
    const { tour: relaxed } = await api.updateTour(
      UpdateTourInput.parse({ id: tour.id, rules: off }),
    );
    expect(relaxed.warnings.some((warning) => warning.code === 'customs-missing')).toBe(false);
  });
});

describe('events', () => {
  async function withEvents() {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-events-'));
    const api = new TourApi({
      airports: source,
      now: () => now,
      ownEvents: new EventLibrary(directory),
    });
    return { api, folder: directory };
  }

  it('lists the catalog: dated events not over yet, then the others', async () => {
    const api = new TourApi({ airports: source, now: () => now });
    const ids = (await api.listEvents()).events.map((event) => event.id);
    expect(ids.indexOf('riat-2027')).toBeLessThan(ids.indexOf('airventure-2027'));
    expect(ids.indexOf('airventure-2027')).toBeLessThan(ids.indexOf('farnborough'));
    expect(ids).not.toContain('sun-n-fun-2027');
    expect((await api.listEvents(true)).events.map((event) => event.id)).toContain(
      'sun-n-fun-2027',
    );
    await expect(
      api.addEvent(AddEventInput.parse({ name: 'Fly-in', ident: 'EDFE' })),
    ).rejects.toMatchObject({ code: ApiErrorCode.noTourStore });
  });

  it('keeps own events, with dates or without, and removes them', async () => {
    const { api, folder } = await withEvents();
    const dated = await api.addEvent(
      AddEventInput.parse({
        name: ' Club fly-in ',
        ident: 'edfe',
        startDate: '2027-06-20',
        endDate: '2027-06-21',
      }),
    );
    expect(dated).toMatchObject({ name: 'Club fly-in', ident: 'EDFE', source: null, url: null });
    const undated = await api.addEvent(
      AddEventInput.parse({ name: 'Grass days', ident: 'EDFM', recurrence: 'Every August' }),
    );
    expect(undated.startDate).toBeUndefined();
    const ids = (await api.listEvents()).events.map((event) => event.id);
    // Among the dated events by its date: before RIAT (16 July 2027).
    expect(ids.indexOf(dated.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(dated.id)).toBeLessThan(ids.indexOf('riat-2027'));
    expect(ids).toContain(undated.id);
    const stored = JSON.parse(await readFile(path.join(folder, EventFile.name), 'utf8'));
    expect(stored.events).toHaveLength(2);

    await api.removeEvent({ id: dated.id });
    expect((await api.listEvents()).events.map((event) => event.id)).not.toContain(dated.id);
    await expect(api.removeEvent({ id: dated.id })).rejects.toMatchObject({
      code: ApiErrorCode.notFound,
    });
    expect(() =>
      AddEventInput.parse({ name: 'Half', ident: 'EDFE', startDate: '2027-06-20' }),
    ).toThrow();
    expect(() =>
      AddEventInput.parse({
        name: 'Backwards',
        ident: 'EDFE',
        startDate: '2027-06-21',
        endDate: '2027-06-20',
      }),
    ).toThrow();
  });
});

describe('airline routes', () => {
  const header = 'Callsign,Code,Number,AirlineCode,AirportCodes';
  // G55 is the hub: five routes; one pair goes nowhere near it.
  const routes = [
    header,
    'GRD1,GRD,1,GRD,G55-G56',
    'GRD2,GRD,2,GRD,G56-G55',
    'GRD3,GRD,3,GRD,G55-G65',
    'GRD4,GRD,4,GRD,G55-G45-G44',
    'GRD5,GRD,5,GRD,G55-G99',
    'GRD6,GRD,6,GRD,G55-XXXX',
    'GRD7,GRD,7,GRD,G00-G01',
  ].join('\n');

  /** Wikidata's hubs: Old Grid's is G56, a Grid Air of other years has G01. */
  const wikidataAnswer = {
    results: {
      bindings: [
        {
          airline: { value: 'Q1' },
          icao: { value: 'OGD' },
          name: { value: 'Old Grid' },
          hubIcao: { value: 'G56' },
        },
        {
          airline: { value: 'Q2' },
          icao: { value: 'GRD' },
          name: { value: 'Grid Air' },
          hubIcao: { value: 'G01' },
        },
      ],
    },
  };

  async function withAirlines(online = true, wikidata = false) {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airlines-'));
    const api = new TourApi({
      airports: source,
      now: () => now,
      airlineData: new AirlineData(directory, async (url) => {
        if (!online) throw new Error('offline');
        if (wikidata && url.startsWith('https://query.wikidata.org/sparql?')) {
          return strToU8(JSON.stringify(wikidataAnswer));
        }
        if (url.endsWith('airlines.csv')) {
          return strToU8('Code,Name,ICAO,IATA\nGRD,Grid Air,GRD,GR\nNWX,Newer Wings,NWX,\n');
        }
        if (url.endsWith('GRD-all.csv')) return strToU8(routes);
        if (url.endsWith('airlines.dat')) {
          return strToU8(
            [
              '7,"Old Grid",\\N,"OG","OGD","","Ukraine","N"',
              '8,"Grid Air",\\N,"GR","GRD","","Moldova","Y"',
            ].join('\n'),
          );
        }
        if (url.endsWith('airports.dat')) {
          return strToU8(
            '1,"Field","X","Ukraine","F55","G55",49.5,30,0,2,"E","x","airport","x"' + '\n',
          );
        }
        if (url.endsWith('routes.dat')) {
          return strToU8(
            [
              'OG,7,F55,1,G56,2,,0,AN2',
              'OG,7,G56,2,F55,1,,0,AN2',
              'GR,8,G65,3,G56,2,,0,AN2',
              'GR,8,G65,3,G55,1,,0,AN2',
              'GR,8,G65,3,G45,4,,0,AN2',
              'GR,8,G65,3,G44,5,,0,AN2',
              'GR,8,G65,3,G99,6,,0,AN2',
            ].join('\n'),
          );
        }
        throw new Error('404');
      }),
    });
    return api;
  }

  it('searches the downloaded list by code or name', async () => {
    const api = await withAirlines();
    expect((await api.searchAirlines({ query: 'grid', historic: false })).fetchedAt).toBeNull();
    await api.refreshAirlines();
    const found = await api.searchAirlines({ query: 'GR', historic: false });
    expect(found.airlines.map((airline) => airline.code)).toEqual(['GRD']);
    expect(found.source.license).toBe('CC0 1.0');
  });

  it("gives an airline's routes through its hubs, with gaps, and all of them on request", async () => {
    const api = await withAirlines();
    await api.refreshAirlines();
    const network = await api.airlineNetwork(
      AirlineNetworkInput.parse({ code: 'grd', aircraftClass: AircraftClassId.lightPiston }),
    );
    expect(network.airline.name).toBe('Grid Air');
    expect(network.hubs).toEqual(['G55']);
    expect(network.allRoutes).toBe(7);
    expect(network.routes.every((route) => route.viaHub)).toBe(true);
    const gap = (to: string) => network.routes.find((route) => route.to === to)?.gap;
    expect(gap('XXXX')).toBe('unknown-airport');
    expect(gap('G99')).toBe('too-long');
    expect(gap('G56')).toBeNull();
    const all = await api.airlineNetwork(
      AirlineNetworkInput.parse({
        code: 'GRD',
        aircraftClass: AircraftClassId.lightPiston,
        hubsOnly: false,
      }),
    );
    expect(all.routes).toHaveLength(7);
  });

  it("gives every airline OpenFlights' country, base and routes of 2014 until it is opened", async () => {
    const api = await withAirlines();
    await api.refreshAirlines();
    const before = await api.searchAirlines({ query: 'GRD', historic: false });
    expect(before.airlines[0]).toMatchObject({
      country: 'Moldova',
      base: 'G65',
      routes: 5,
      factsOf2014: true,
    });
    expect(before.countries).toEqual([{ country: 'Moldova', count: 1 }]);
    expect(
      (await api.searchAirlines({ query: '', historic: false, country: 'Ukraine' })).total,
    ).toBe(0);
    expect((await api.searchAirlines({ query: '', historic: false, base: 'g65' })).total).toBe(1);
    await api.airlineNetwork(
      AirlineNetworkInput.parse({ code: 'GRD', aircraftClass: AircraftClassId.lightPiston }),
    );
    const opened = await api.searchAirlines({ query: '', historic: false, base: 'G55' });
    expect(opened.airlines[0]).toMatchObject({ code: 'GRD', base: 'G55', routes: 7 });
    expect(opened.airlines[0]?.factsOf2014).toBeUndefined();
  });

  it('lists an opened airline first, with its base and number of routes', async () => {
    const api = await withAirlines();
    await api.refreshAirlines();
    await api.airlineNetwork(
      AirlineNetworkInput.parse({ code: 'GRD', aircraftClass: AircraftClassId.lightPiston }),
    );
    const listed = await api.searchAirlines({ query: '', historic: false });
    expect(listed.total).toBeGreaterThan(0);
    expect(listed.airlines[0]).toMatchObject({ code: 'GRD', base: 'G55', routes: 7 });
  });

  it('flies an airline tour as the fleet: parts split by aircraft, each its own', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-fleet-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 300).padStart(12, '0')}`,
    });
    const input = AirlineTourInput.parse({
      code: 'grd',
      routes: [
        ['G55', 'G56'],
        ['G55', 'G65'],
        ['G55', 'G45'],
        ['G45', 'G44'],
        ['G00', 'G01'],
      ],
      partLegs: 3,
    });
    const preview = await api.previewAirlineTour(input);
    expect(preview.fleet?.reduce((sum, part) => sum + part.routes, 0)).toBe(preview.routes);
    const view = await api.createAirlineTour(input);
    expect(view.stages).toHaveLength(
      (preview.fleet ?? []).reduce((sum, part) => sum + part.parts, 0),
    );
    const classes = await Promise.all(
      view.grandTour.stages.map(
        async (stage) => present(await library.get(stage.tourId)).aircraft.classId,
      ),
    );
    const expected = (preview.fleet ?? []).flatMap((part) =>
      Array.from({ length: part.parts }, () => part.aircraftClass),
    );
    expect(classes).toEqual(expected);
    expect(view.grandTour.airline?.fleetClasses).toHaveLength(5);

    // Planned again, each route keeps its aircraft.
    const again = await api.replanGrandTour({ id: view.grandTour.id });
    const replanned = await Promise.all(
      again.grandTour.stages.map(
        async (stage) => present(await library.get(stage.tourId)).aircraft.classId,
      ),
    );
    expect(new Set(replanned)).toEqual(new Set(classes));
    expect(again.grandTour.airline?.fleetClasses).toEqual(view.grandTour.airline?.fleetClasses);
  });

  it('chains the routes into an airline tour with positioning legs, and plans the rest again', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-tour-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    let tick = 0;
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      // Flown outside the tour, the other way round.
      flown: async () => [['G56', 'G55']],
      now: () => new Date(now.getTime() + (tick += 1) * 1000),
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    const input = AirlineTourInput.parse({
      code: 'grd',
      aircraftClass: AircraftClassId.lightPiston,
      routes: [
        ['G55', 'G56'],
        ['G55', 'G65'],
        ['G55', 'G45'],
        ['G45', 'G44'],
        ['G00', 'G01'],
        ['G55', 'XXXX'],
      ],
      start: 'G56',
      partLegs: 3,
    });
    const preview = await api.previewAirlineTour(input);
    expect(preview.airline).toEqual({ code: 'GRD', name: 'GRD' });
    expect(preview.routes).toBe(5);
    expect(preview.unknown).toEqual([['G55', 'XXXX']]);
    expect(preview.stops[0]?.ident).toBe('G56');
    expect(preview.positioning).toBeGreaterThan(0);
    expect(preview.jumps).toBe(0);

    const view = await api.createAirlineTour(input);
    expect(view.grandTour.airline?.routes).toHaveLength(5);
    expect(view.grandTour.name).toBe('GRD (GRD)');
    expect(view.stages.length).toBe(Math.ceil(preview.legs / 3));
    const tours = await Promise.all(
      view.grandTour.stages.map(async (stage) => present(await library.get(stage.tourId))),
    );
    const legs = tours.flatMap((tour) => tour.legs);
    expect(legs).toHaveLength(preview.legs);
    expect(legs.filter((leg) => leg.positioning === true)).toHaveLength(preview.positioning);
    expect((await api.listGrandTours()).grandTours[0]?.airline).toBe('GRD');
    expect(view.airline).toMatchObject({ total: 5, flown: 1 });
    expect(view.airline?.routes.find((route) => route.to === 'G56')?.flown).toBe(true);

    // Planned again for another time, a part keeps its positioning marks.
    const marked = present(tours.find((tour) => tour.legs.some((leg) => leg.positioning === true)));
    const moved = await api.updateTour({ id: marked.id, plannedAt: '2027-03-01T09:00:00Z' });
    expect(moved.tour.plannedAt).not.toBe(marked.plannedAt);
    expect(moved.tour.legs.map((leg) => leg.positioning === true)).toEqual(
      marked.legs.map((leg) => leg.positioning === true),
    );

    // Nothing flown yet: planned again from G00, every route still in.
    const again = await api.replanGrandTour({ id: view.grandTour.id, from: 'G00' });
    expect(again.grandTour.replans).toBe(1);
    expect(again.grandTour.stages[0]?.idents[0]).toBe('G00');
  });

  it('gives a jet airline tour its IFR routes when the navdata is there', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-ifr-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      navdata: testNavdata(),
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    const view = await api.createAirlineTour(
      AirlineTourInput.parse({
        aircraftClass: AircraftClassId.jet,
        routes: [
          ['G00', 'G55'],
          ['G55', 'G05'],
        ],
      }),
    );
    const legs = (
      await Promise.all(
        view.grandTour.stages.map(async (stage) => present(await library.get(stage.tourId))),
      )
    ).flatMap((tour) => tour.legs);
    expect(legs.length).toBeGreaterThan(0);
    expect(legs.every((leg) => leg.ifr?.cycle === '2612')).toBe(true);
  });

  it("flies out-and-backs from the hub, and the pilot's own list with no airline", async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-own-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    const view = await api.createAirlineTour(
      AirlineTourInput.parse({
        aircraftClass: AircraftClassId.lightPiston,
        style: 'out-and-back',
        routes: [
          ['G55', 'G56'],
          ['G65', 'G55'],
          ['G00', 'G01'],
        ],
        partLegs: 4,
        source: 'Lviv airport timetable, winter 1964/65',
      }),
    );
    expect(view.grandTour.name).toBe('My routes');
    expect(view.grandTour.airline?.source).toBe('Lviv airport timetable, winter 1964/65');
    expect(view.grandTour.airline).toMatchObject({ code: '', style: 'out-and-back', hub: 'G55' });
    expect(view.grandTour.airline?.routes).toHaveLength(2);
    expect(view.stages.map((stage) => stage.idents)).toEqual([['G55', 'G65', 'G55', 'G56', 'G55']]);
    const again = await api.replanGrandTour({ id: view.grandTour.id, from: 'G00' });
    expect(again.grandTour.stages[0]?.idents[0]).toBe('G55');
  });

  it('flies a saved timetable on the days and at the times printed', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-timetable-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const timetables = new TimetableLibrary(directory);
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      timetables,
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    const imported = await api.importTimetable({
      ...ImportTimetableInput.parse({
        title: 'Board',
        timeBasis: 'moscow',
        currency: 'руб.',
        layout: 'airport-board',
        origin: { city: 'Fifty-six', ident: 'G56' },
        lines: [
          {
            to: 'Fifty-five',
            toIdent: 'G55',
            days: '1, 3, 5',
            departs: '9-00',
            arrives: '10-00',
            fare: '12',
            flightNumber: '105',
          },
        ],
      }),
      save: true,
    });
    // Tuesday 15 June 2027, 06:00 UTC: the next flight is Wednesday, 09:00 Moscow time.
    const view = await api.createAirlineTour(
      AirlineTourInput.parse({
        aircraftClass: AircraftClassId.lightPiston,
        routes: imported.routes,
        start: 'G56',
        plannedAt: now.toISOString(),
        timetableId: imported.timetable.id,
      }),
    );
    const tour = present(await library.get(present(view.grandTour.stages[0]).tourId));
    expect(tour.legs[0]).toMatchObject({
      from: 'G56',
      to: 'G55',
      departAt: '2027-06-16T06:00:00.000Z',
      arriveAt: '2027-06-16T07:00:00.000Z',
      minutes: 60,
      timetable: {
        flightNumber: '105',
        days: '1, 3, 5',
        departs: '9-00',
        arrives: '10-00',
        fare: '12',
        currency: 'руб.',
      },
    });
    expect(tour.plannedAt).toBe('2027-06-16T06:00:00.000Z');
    // Planned again for another time: still the same timetable flight.
    const moved = await api.updateTour({ id: tour.id, plannedAt: '2027-07-01T09:00:00Z' });
    expect(moved.tour.legs[0]?.timetable?.flightNumber).toBe('105');
    await expect(
      api.createAirlineTour(
        AirlineTourInput.parse({
          aircraftClass: AircraftClassId.lightPiston,
          routes: imported.routes,
          timetableId: '00000000-0000-4000-8000-000000000999',
        }),
      ),
    ).rejects.toThrow(/timetable/i);
  });

  it('gives historic airlines from OpenFlights, airports turned into ICAO idents', async () => {
    const api = await withAirlines();
    expect((await api.searchAirlines({ query: 'old', historic: true })).fetchedAt).toBeNull();
    const list = await api.refreshAirlines({ historic: true });
    expect(list.source).toMatchObject({ name: 'OpenFlights', historic: true });
    expect(list.airlines).toContainEqual({
      code: 'OGD',
      name: 'Old Grid',
      icao: 'OGD',
      iata: 'OG',
      country: 'Ukraine',
      routes: 1,
    });
    const network = await api.airlineNetwork(
      AirlineNetworkInput.parse({
        code: 'OGD',
        aircraftClass: AircraftClassId.lightPiston,
        hubsOnly: false,
        historic: true,
      }),
    );
    expect(network.airline.name).toBe('Old Grid');
    expect(network.routes.map((route) => [route.from, route.to])).toEqual([['G55', 'G56']]);
    expect(network.source.historic).toBe(true);
  });

  it('gives an airline with no base from routes its Wikidata hub, and keeps only those with routes on request', async () => {
    const api = await withAirlines(true, true);
    const list = await api.refreshAirlines({ historic: true });
    // Old Grid flies one route, too few for a base: Wikidata's hub stands in.
    expect(list.airlines.find((airline) => airline.code === 'OGD')).toMatchObject({
      routes: 1,
      base: 'G56',
      hubs: ['G56'],
      baseOfWikidata: true,
    });
    // Grid Air's base comes from its routes, not from Wikidata.
    const grid = list.airlines.find((airline) => airline.code === 'GRD');
    expect(grid).toMatchObject({ base: 'G65', routes: 5 });
    expect(grid?.baseOfWikidata).toBeUndefined();
    expect((await api.searchAirlines({ query: '', historic: true, base: 'G56' })).total).toBe(1);
    const all = await api.searchAirlines({ query: '', historic: true });
    const flown = await api.searchAirlines({ query: '', historic: true, withRoutes: true });
    expect(all.total).toBe(2);
    expect(flown.total).toBe(2);
    expect(flown.airlines.every((airline) => (airline.routes ?? 0) > 0)).toBe(true);
    // The current list knows routes only once opened: the filter leaves it whole.
    await api.refreshAirlines();
    // Newer Wings is not in OpenFlights: its routes are unknown until opened, not none.
    const current = await api.searchAirlines({ query: '', historic: false, withRoutes: true });
    expect(current.airlines.map((airline) => airline.code)).toContain('NWX');
  });

  it('says when the data cannot be downloaded', async () => {
    const api = await withAirlines(false);
    await expect(api.refreshAirlines()).rejects.toMatchObject({
      code: ApiErrorCode.noAirlineData,
    });
    await expect(
      api.airlineNetwork(
        AirlineNetworkInput.parse({ code: 'GRD', aircraftClass: AircraftClassId.lightPiston }),
      ),
    ).rejects.toMatchObject({ code: ApiErrorCode.noAirlineData });
  });
});

describe('cycling race tours', () => {
  it('makes a tour of a race edition, with transfers and climbs', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const pool = source.generatorPool();
    const [first, second, third] = pool;
    if (first === undefined || second === undefined || third === undefined) throw new Error('pool');
    const at = (airport: GeneratorAirport, name: string) => ({
      name,
      qid: 'Q1',
      latitude: airport.latitude,
      longitude: airport.longitude,
    });
    const edition: CyclingEdition = {
      id: 'test-race-2027',
      race: CyclingRace.giro,
      year: 2027,
      sources: [{ name: 'Organiser', url: 'https://example.org/', checkedOn: '2026-12-10' }],
      restDays: [],
      stages: [
        {
          number: 1,
          date: '2027-05-08',
          start: at(first, 'Uno'),
          finish: at(second, 'Due'),
          kind: 'flat',
          km: 150,
          climbs: [
            {
              ...at(second, 'Passo'),
              category: '1',
              elevationMeters: 1500,
            },
          ],
        },
        {
          number: 2,
          date: '2027-05-09',
          start: at(third, 'Tre'),
          finish: at(first, 'Uno'),
          kind: null,
          km: null,
          climbs: [],
        },
      ],
    };
    const api = new TourApi({ airports: source, tours: library, cyclingEditions: [edition] });
    expect(api.listCyclingEditions().editions.map((entry) => entry.raceName)).toEqual([
      "Giro d'Italia",
    ]);
    const input = { edition: edition.id, aircraftClass: AircraftClassId.lightPiston };
    const preview = api.previewCyclingTour(input);
    expect(preview.legs.map((leg) => leg.stage)).toEqual([1, null, 2]);
    const { tour } = await api.createCyclingTour(input);
    expect(tour.name).toBe("Giro d'Italia 2027");
    expect(tour.legs[1]?.positioning).toBe(true);
    expect(tour.legs[0]?.waypoints[0]?.name).toBe('Passo (1500 m)');
    expect(tour.legs[0]?.booklet?.en).toContain('Stage 1');
    expect(tour.legs[0]?.booklet?.en).toMatch(/- Start Uno: at \w+/);
    await expect(api.createCyclingTour({ ...input, edition: 'none' })).rejects.toBeInstanceOf(
      ApiError,
    );

    // By week: a rest day after stage 1, so the transfer opens week 2.
    const weekly = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      cyclingEditions: [{ ...edition, restDays: ['2027-05-08'] }],
    });
    const view = await weekly.createCyclingWeeks({
      ...input,
      plannedAt: '2027-05-01T08:00:00.000Z',
    });
    expect(view.grandTour.name).toBe("Giro d'Italia 2027");
    expect(view.grandTour.authored?.url).toBe('https://example.org/');
    const parts = await Promise.all(
      view.grandTour.stages.map(async (stage) => (await weekly.getTour({ id: stage.tourId })).tour),
    );
    expect(parts.map((part) => part.name)).toEqual([
      "Giro d'Italia 2027, week 1",
      "Giro d'Italia 2027, week 2",
    ]);
    expect(parts.map((part) => part.legs.length)).toEqual([1, 2]);
    expect(parts[1]?.legs[0]?.positioning).toBe(true);
    expect(Date.parse(parts[1]?.plannedAt ?? '') - Date.parse(parts[0]?.plannedAt ?? '')).toBe(
      7 * 24 * 3600 * 1000,
    );
  });
});

describe('one-day cycling races', () => {
  it('makes one flight over the course, briefed with its points', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-api-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const [first, second] = source.generatorPool();
    if (first === undefined || second === undefined) throw new Error('pool');
    const at = (airport: GeneratorAirport, name: string) => ({
      name,
      qid: 'Q1',
      latitude: airport.latitude,
      longitude: airport.longitude,
    });
    const edition: CyclingEdition = {
      id: 'test-classic-2027',
      race: CyclingRace.parisRoubaix,
      year: 2027,
      sources: [{ name: 'Source', url: 'https://example.org/', checkedOn: '2026-12-25' }],
      restDays: [],
      stages: [
        {
          number: 1,
          date: '2027-04-11',
          start: at(first, 'Uno'),
          finish: at(first, 'Uno'),
          kind: 'flat, cobbles',
          km: 250,
          climbs: [
            { ...at(second, 'Sector'), category: null, elevationMeters: null, kind: 'cobbles' },
          ],
        },
      ],
    };
    const api = new TourApi({ airports: source, tours: library, cyclingEditions: [edition] });
    expect(api.listCyclingEditions().editions[0]?.format).toBe('one-day');
    const input = { edition: edition.id, aircraftClass: AircraftClassId.lightPiston };
    // A loop back to the same airport is as long as the way round its points.
    expect(api.previewCyclingTour(input).legs[0]?.distanceNm).toBeGreaterThan(0);
    const { tour } = await api.createCyclingTour(input);
    expect(tour.name).toBe('Paris–Roubaix 2027');
    expect(tour.description).toContain('The course is approximate');
    expect(tour.legs).toHaveLength(1);
    expect(tour.legs[0]?.booklet?.en).toContain('One-day race, 2027-04-11');
    expect(tour.legs[0]?.booklet?.en).toContain('- Sector (cobbles)');
  });
});

describe('airline schedules', () => {
  /** The pilot's schedules file: Grid Air flies G56–G55 on Wednesdays at 09:00 local. */
  async function withSchedules() {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-schedules-'));
    const file = path.join(directory, 'Database.db');
    const database = new DatabaseSync(file);
    database.exec(
      'CREATE TABLE Database (Compagnies TEXT, ICAO_DEP TEXT, ICAO_ARR TEXT, Avion TEXT, Heure_DEP TEXT, Numero_Vol TEXT, Registration TEXT, Jours TEXT)',
    );
    const insert = database.prepare('INSERT INTO Database VALUES (?, ?, ?, ?, ?, ?, NULL, ?)');
    insert.run('Grid Air', 'G56', 'G55', 'Antonov An-2', '09:00', 'GRD105', 'Mercredi');
    insert.run('Grid Air', 'G55', 'G56', 'Antonov An-2', '13:00', 'GRD106', 'Mercredi');
    database.close();
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      scheduleData: new ScheduleData(path.join(directory, 'schedules'), () => now),
      now: () => now,
      newId: () => `00000000-0000-4000-8000-${String((ids += 1) + 100).padStart(12, '0')}`,
    });
    return { api, library, file };
  }

  it('reads the file and lists its airlines like the downloaded ones', async () => {
    const { api, file } = await withSchedules();
    expect((await api.searchAirlines({ query: '', historic: false, schedules: true })).total).toBe(
      0,
    );
    const list = await api.importSchedules({ file });
    expect(list.source).toMatchObject({ name: 'Random Flight Database', schedules: true });
    expect(list.fetchedAt).toBe(now.toISOString());
    expect(list.airlines).toEqual([
      { code: 'GRD', name: 'Grid Air', icao: 'GRD', iata: '', routes: 1 },
    ]);
    const network = await api.airlineNetwork(
      AirlineNetworkInput.parse({ code: 'GRD', schedules: true, hubsOnly: false }),
    );
    expect(network.airline.name).toBe('Grid Air');
    expect(network.routes.map((route) => [route.from, route.to])).toEqual([['G55', 'G56']]);
    await expect(
      api.importSchedules({ file: path.join(path.dirname(file), 'none.zip') }),
    ).rejects.toMatchObject({ code: ApiErrorCode.noSchedules });
  });

  it("flies the airline's flights on their weekdays and at their times", async () => {
    const { api, library, file } = await withSchedules();
    await api.importSchedules({ file });
    // Tuesday 15 June 2027, 06:00 UTC: the next flight is Wednesday 09:00 at G56 (UTC+2).
    const view = await api.createAirlineTour(
      AirlineTourInput.parse({
        code: 'GRD',
        schedules: true,
        aircraftClass: AircraftClassId.lightPiston,
        routes: [['G56', 'G55']],
        start: 'G56',
        plannedAt: now.toISOString(),
      }),
    );
    expect(view.grandTour.name).toBe('Grid Air (GRD)');
    const tour = present(await library.get(present(view.grandTour.stages[0]).tourId));
    expect(tour.legs[0]).toMatchObject({
      from: 'G56',
      to: 'G55',
      departAt: '2027-06-16T07:00:00.000Z',
      timetable: { flightNumber: 'GRD105', days: '3', departs: '09:00' },
    });
  });

  it('merges the schedules into the one list and times the legs they have', async () => {
    const { api, library, file } = await withSchedules();
    await api.importSchedules({ file });
    const list = await api.searchAirlines({ query: 'grid', historic: false, merged: true });
    expect(list.airlines).toEqual([
      expect.objectContaining({ name: 'Grid Air', sources: { schedules: 'GRD' }, routes: 1 }),
    ]);
    expect(list.sourceDates).toMatchObject({ schedules: now.toISOString(), current: null });
    const network = await api.airlineNetwork(
      AirlineNetworkInput.parse({ code: 'GRD', sources: { schedules: 'GRD' }, hubsOnly: false }),
    );
    expect(network.routes.map((route) => route.sources)).toEqual([['schedules']]);
    expect(network.routes[0]?.departures).toEqual([
      { from: 'G55', to: 'G56', flightNumber: 'GRD106', days: [3], departs: '13:00' },
      { from: 'G56', to: 'G55', flightNumber: 'GRD105', days: [3], departs: '09:00' },
    ]);
    expect(network.parts?.map((part) => part.source)).toEqual(['schedules']);
    const view = await api.createAirlineTour(
      AirlineTourInput.parse({
        code: 'GRD',
        sources: { schedules: 'GRD' },
        aircraftClass: AircraftClassId.lightPiston,
        routes: [['G56', 'G55']],
        start: 'G56',
        plannedAt: now.toISOString(),
      }),
    );
    const tour = present(await library.get(present(view.grandTour.stages[0]).tourId));
    expect(tour.legs[0]?.departAt).toBe('2027-06-16T07:00:00.000Z');
  });
});

describe('airline list problems found by the pilot', () => {
  /**
   * Grid Air flies from G56 to five fields: G56 is its base. The list and
   * OpenFlights name no country; the airports are all in Ukraine. A saved
   * timetable of the pilot has one more Grid Air flight, GRD 7 to G57.
   */
  async function withGridAir() {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-airline-problems-'));
    const file = path.join(directory, 'Database.db');
    const database = new DatabaseSync(file);
    database.exec(
      'CREATE TABLE Database (Compagnies TEXT, ICAO_DEP TEXT, ICAO_ARR TEXT, Avion TEXT, Heure_DEP TEXT, Numero_Vol TEXT, Registration TEXT, Jours TEXT)',
    );
    const insert = database.prepare('INSERT INTO Database VALUES (?, ?, ?, ?, ?, ?, NULL, ?)');
    for (const [index, to] of ['G50', 'G51', 'G52', 'G53', 'G54'].entries()) {
      insert.run('Grid Air', 'G56', to, 'Antonov An-2', '09:00', `GRD10${index}`, 'Mercredi');
    }
    database.close();
    const timetables = new TimetableLibrary(path.join(directory, 'timetables'));
    await timetables.save({
      format: TimetableFormat.name,
      formatVersion: TimetableFormat.version,
      id: '00000000-0000-4000-8000-000000000777',
      title: 'Grid Air summer',
      issuer: null,
      validFrom: null,
      validTo: null,
      timeBasis: TimeBasis.local,
      currency: null,
      layout: TimetableLayout.airportBoard,
      pictureName: null,
      lines: [
        {
          from: 'Field G56',
          to: 'Field G57',
          fromIdent: 'G56',
          toIdent: 'G57',
          flightNumber: 'GRD 7',
          aircraft: null,
          days: '1',
          departs: '12:00',
          arrives: null,
          fare: null,
          remarks: null,
          reading: LineReading.sure,
        },
      ],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    const progress: ScheduleImportProgress[] = [];
    const api = new TourApi({
      airports: {
        ...source,
        // The airport database knows each field's country.
        airport: (ident) =>
          pool.some((airport) => airport.ident === ident)
            ? ({ ident, isoCountry: 'UA' } as AirportDetail)
            : undefined,
      },
      tours: new TourLibrary(path.join(directory, 'tours'), 'test'),
      grandTours: new GrandTourLibrary(path.join(directory, 'grand-tours')),
      scheduleData: new ScheduleData(path.join(directory, 'schedules'), () => now),
      timetables,
      onScheduleProgress: (next) => progress.push(next),
      now: () => now,
    });
    return { api, file, progress };
  }

  // Reported: airlines without a country in the list had an empty Country cell.
  it('gives an airline the list names no country that of its base', async () => {
    const { api, file } = await withGridAir();
    await api.importSchedules({ file });
    const list = await api.searchAirlines({ query: 'GRD', historic: false, merged: true });
    expect(list.airlines[0]).toMatchObject({ name: 'Grid Air', base: 'G56', country: 'Ukraine' });
    expect(list.countries).toEqual([{ country: 'Ukraine', count: 1 }]);
  });

  // Asked: the boards and own timetables shown in the airline list, not in a fold of their own.
  it("joins a saved timetable's flights to the airline by the code in their numbers", async () => {
    const { api, file } = await withGridAir();
    await api.importSchedules({ file });
    const list = await api.searchAirlines({ query: 'GRD', historic: false, merged: true });
    expect(list.airlines[0]?.sources).toEqual({ schedules: 'GRD', board: 'GRD' });
    const network = await api.airlineNetwork(
      AirlineNetworkInput.parse({
        code: 'GRD',
        sources: { schedules: 'GRD', board: 'GRD' },
        hubsOnly: false,
      }),
    );
    const toG57 = network.routes.find((route) => route.to === 'G57' || route.from === 'G57');
    expect(toG57?.sources).toEqual(['board']);
    expect(toG57?.departures).toEqual([
      {
        from: 'G56',
        to: 'G57',
        flightNumber: 'GRD7',
        days: [1],
        departs: '12:00',
        board: { title: 'Grid Air summer' },
      },
    ]);
    expect(network.parts?.find((part) => part.source === 'board')?.boards).toEqual([
      { title: 'Grid Air summer' },
    ]);
  });

  // Reported: the import showed no stage; the line must also go when reading fails.
  it('ends the import progress also when the file cannot be read', async () => {
    const { api, progress } = await withGridAir();
    await expect(
      api.importSchedules({ file: path.join(directory ?? '', 'none.zip') }),
    ).rejects.toMatchObject({ code: ApiErrorCode.noSchedules });
    expect(progress.at(-1)).toEqual({ stage: ScheduleImportStage.done });
  });
});

describe('IVAO flight plan of a saved leg', () => {
  // Reported: imported tours have no alternates, and a VFR route was only coordinates.
  it('adds the nearest alternates and names the waypoints by their settlements', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-ivao-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const fields = [
      { ...field('EDFM', 49.47, 8.51) },
      { ...field('EDFZ', 49.6, 8.4) },
      { ...field('EDFY', 49.3, 8.7) },
      { ...field('G777', 49.48, 8.52) },
    ];
    const api = new TourApi({
      airports: { ...source, generatorPool: () => fields },
      tours: library,
      now: () => now,
      nearestSettlement: async () => 'Lampertheim',
    });
    const tour = sampleTour();
    const [leg] = tour.legs;
    if (leg === undefined) throw new Error('expected a leg');
    await library.create({
      ...tour,
      legs: [
        {
          ...leg,
          waypoints: [{ ident: null, name: null, latitude: 49.6, longitude: 8.47, radiusNm: 2 }],
        },
      ],
    });
    const { plan, link } = await api.ivaoFlightPlan({ id: tour.id, leg: 0 });
    expect(plan).toMatchObject({
      alternativeId: 'EDFZ',
      alternative2Id: 'EDFY',
      route: 'DCT LAMPERTHEIM',
    });
    expect(link).toContain('https://fpl.ivao.aero/flight-plans/create?flightPlan=');
    await expect(api.ivaoFlightPlan({ id: tour.id, leg: 1 })).rejects.toMatchObject({
      code: ApiErrorCode.noSuchLeg,
    });
  });
});

describe('names of waypoints', () => {
  it('names a point by its place, numbers the others, and keeps the flown legs', async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-names-'));
    const library = new TourLibrary(path.join(directory, 'tours'), 'test');
    const api = new TourApi({
      airports: source,
      tours: library,
      now: () => now,
      nearbyPlaces: async ({ latitude }) => {
        if (latitude === 49.7) throw new Error('timeout');
        return latitude === 49.6 ? [{ name: 'Old Castle', distanceKm: 0.3 }] : [];
      },
    });
    const tour = sampleTour();
    const [leg] = tour.legs;
    if (leg === undefined) throw new Error('expected a leg');
    const point = (latitude: number) => ({
      ident: 'POI',
      name: null,
      latitude,
      longitude: 8.47,
      radiusNm: null,
    });
    const waypoints = [point(49.5), point(49.6), point(49.7)];
    await library.create({ ...tour, legs: [{ ...leg, waypoints }] });
    const result = await api.nameWaypoints({ id: tour.id });
    expect(result).toMatchObject({ named: 1, numbered: 2, unanswered: 1 });
    expect(result.tour.legs[0]).toEqual({
      ...leg,
      waypoints: [
        { ...point(49.5), ident: 'POI1' },
        { ...point(49.6), ident: 'Old-Castle', name: 'Old Castle' },
        { ...point(49.7), ident: 'POI2' },
      ],
    });
    expect(result.tour.progress).toEqual(tour.progress);
  });

  it('gives the points of imported plans idents of their own through the tour', async () => {
    const { api } = await withLibrary();
    const point = (ident: string, type: string, lat: number, lon: number) =>
      `<Waypoint><Ident>${ident}</Ident><Type>${type}</Type><Pos Lon="${lon}" Lat="${lat}" Alt="0"/></Waypoint>`;
    const plan = (points: readonly string[]) =>
      `<LittleNavmap><Flightplan><Header><FlightplanType>VFR</FlightplanType></Header>` +
      `<Waypoints>${points.join('')}</Waypoints></Flightplan></LittleNavmap>`;
    const { tour } = await api.importLnmpln({
      aircraftClass: AircraftClassId.lightPiston,
      plans: [
        {
          name: 'a.lnmpln',
          text: plan([
            point('G55', 'AIRPORT', 49.5, 30),
            point('POI', 'USER', 49.6, 30.2),
            point('POI', 'USER', 49.6, 30.4),
            point('G56', 'AIRPORT', 49.5, 30.6),
          ]),
        },
        {
          name: 'b.lnmpln',
          text: plan([
            point('G56', 'AIRPORT', 49.5, 30.6),
            point('POI', 'USER', 49.7, 30.5),
            point('G66', 'AIRPORT', 50, 30.6),
          ]),
        },
      ],
    });
    expect(tour.legs.map((leg) => leg.waypoints.map(({ ident }) => ident))).toEqual([
      ['POI1', 'POI2'],
      ['POI3'],
    ]);
  });
});
