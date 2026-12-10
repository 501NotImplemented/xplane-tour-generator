import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  AircraftProfileLibrary,
  BadgeStore,
  TourApi,
  TourLibrary,
  type AirportSource,
} from '@xtour/api';
import type {
  AirportDetail,
  AirportSummary,
  GeneratorAirport,
  PilotStatistics,
  TafReport,
} from '@xtour/core';
import { ToolName } from '../cli.constants';
import { createMcpServer } from '../mcp-server';

/** A grid of 900 m grass strips 0.5° apart around 49°N 30°E. */
const pool: GeneratorAirport[] = [];
for (let row = 0; row < 10; row += 1) {
  for (let column = 0; column < 10; column += 1) {
    pool.push({
      ident: `G${row}${column}`,
      name: `Field ${row}${column}`,
      latitude: 47 + row * 0.5,
      longitude: 27 + column * 0.6,
      kind: 'land',
      closed: false,
      isoCountry: 'UA',
      airportType: 'small_airport',
      scheduledService: false,
      installedScenery: false,
      military: false,
      runways: [{ lengthMeters: 900, surface: 'grass' }],
    });
  }
}
const source: AirportSource = {
  search: (query) =>
    pool
      .filter((a) => a.ident.startsWith(query))
      .map((a) => ({ ident: a.ident }) as AirportSummary),
  airport: (ident) =>
    pool.some((a) => a.ident === ident) ? ({ ident } as AirportDetail) : undefined,
  generatorPool: () => pool,
  ourAirportsSnapshot: () => null,
};

/** A TAF for 2027-06-15, one prevailing period. */
function taf(station: string, visibilityKm: number, ceilingFeet: number | null): TafReport {
  return {
    station,
    distanceNm: 0,
    raw: `TAF ${station}`,
    validFrom: '2027-06-15T00:00:00Z',
    validTo: '2027-06-16T00:00:00Z',
    periods: [
      {
        from: '2027-06-15T00:00:00Z',
        to: '2027-06-16T00:00:00Z',
        temporary: false,
        probability: null,
        visibilityKm,
        ceilingFeet,
        weather: null,
      },
    ],
  };
}

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function connect() {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-mcp-'));
  const api = new TourApi({
    airports: source,
    tours: new TourLibrary(directory, 'test'),
    aircraftProfiles: new AircraftProfileLibrary(directory),
    badges: new BadgeStore(directory),
    flightHistory: async () => ({ entries: [], flights: [], record: async () => undefined }),
    // Each key as its own text: enough to see the briefing is written in every language.
    ferryText: { locales: () => ['en', 'uk'], text: (_locale, key) => key },
    // G00 under low cloud all day, G11 clear; nothing else has a TAF.
    tafs: async () => ({
      G00: taf('G00', 4, 400),
      G11: taf('G11', 10, null),
    }),
    pilotStatistics: async () =>
      ({ flights: 3, hours: 4.5, countries: ['UA'] }) as unknown as PilotStatistics,
    now: () => new Date('2027-06-15T06:00:00.000Z'),
    pilotHistory: async () => ({ visited: ['G00', 'G11'], lastLanding: null, logbookFlights: 3 }),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(api, { exportFolder: path.join(directory, 'exports') }).connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  return client;
}

const text = (result: Awaited<ReturnType<Client['callTool']>>): string =>
  (result.content as { type: string; text: string }[])[0]?.text ?? '';

describe('MCP server', () => {
  it('imports a Little Navmap performance file and says what a ferry plan lacks', async () => {
    const client = await connect();
    const file = path.join(directory ?? '', 'collected.lnmperf');
    await writeFile(
      file,
      '<LittleNavmap><AircraftPerf><Options><Name>An-28</Name><AircraftType>AN28</AircraftType>' +
        '<FuelAsVolume>0</FuelAsVolume><JetFuel>1</JetFuel></Options><Perf>' +
        '<UsableFuelLbsGal>0.000</UsableFuelLbsGal><Cruise><FuelFlowLbsGalPerHour>0.000' +
        '</FuelFlowLbsGalPerHour><SpeedKtsTAS>0.000</SpeedKtsTAS></Cruise></Perf>' +
        '</AircraftPerf></LittleNavmap>',
    );
    const imported = await client.callTool({
      name: ToolName.importAircraftProfile,
      arguments: { file },
    });
    expect(JSON.parse(text(imported))).toMatchObject({ name: 'An-28', jetFuel: true });
    const listed = await client.callTool({ name: ToolName.listAircraftProfiles, arguments: {} });
    expect(JSON.parse(text(listed)).profiles[0].missing).toEqual([
      'usableFuel',
      'cruiseSpeed',
      'cruiseFuelFlow',
    ]);
  });

  it('plans a ferry flight within range plus reserve, and refuses a missing value', async () => {
    const client = await connect();
    const unset = { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null };
    const profile = {
      name: 'Cub',
      aircraftType: 'J3',
      source: 'manual',
      fileName: null,
      fuelUnit: 'lbs',
      jetFuel: false,
      usableFuel: 150,
      taxiFuel: 10,
      cruise: { speedKts: 120, fuelFlowPerHour: 60 },
      climb: unset,
      descent: unset,
      minRunwayFeet: null,
    };
    const saved = JSON.parse(
      text(await client.callTool({ name: ToolName.saveAircraftProfile, arguments: { profile } })),
    ) as { id: string };
    const plan = JSON.parse(
      text(
        await client.callTool({
          name: ToolName.planFerry,
          arguments: {
            departure: 'G00',
            destination: 'G99',
            profileId: saved.id,
            aircraftClass: 'light-piston',
          },
        }),
      ),
    ) as {
      rangeNm: number;
      legs: { distanceNm: number; alternates: unknown[] }[];
      stops: { stopClass: string; fuelVerified: boolean }[];
    };
    expect(plan.legs.length).toBeGreaterThan(1);
    expect(plan.legs.every((leg) => leg.distanceNm <= plan.rangeNm)).toBe(true);
    expect(plan.legs.every((leg) => leg.alternates.length > 0)).toBe(true);
    expect(plan.stops.every((stop) => stop.stopClass === 'other' && !stop.fuelVerified)).toBe(true);

    const saved2 = await client.callTool({
      name: ToolName.saveFerry,
      arguments: {
        departure: 'G00',
        destination: 'G99',
        profileId: saved.id,
        aircraftClass: 'light-piston',
        name: 'Cub delivery',
      },
    });
    const tourId = (JSON.parse(text(saved2)) as { id: string }).id;
    const tour = JSON.parse(
      text(await client.callTool({ name: ToolName.getTour, arguments: { id: tourId } })),
    ) as {
      type: string;
      warnings: { code: string }[];
      stops: { classification: string | null }[];
      briefings?: Record<string, { text: string }>;
    };
    expect(tour.type).toBe('ferry');
    expect(tour.warnings.some((warning) => warning.code === 'no-alternate')).toBe(false);
    expect(tour.stops.slice(1, -1).every((stop) => stop.classification?.startsWith('fuel'))).toBe(
      true,
    );
    expect(Object.keys(tour.briefings ?? {})).toEqual(['en', 'uk']);
    expect(tour.briefings?.en?.text).toContain('ferryBriefing.assumption.stillAir');

    const lacking = await client.callTool({
      name: ToolName.saveAircraftProfile,
      arguments: { profile: { ...profile, usableFuel: null } },
    });
    const refused = await client.callTool({
      name: ToolName.planFerry,
      arguments: {
        departure: 'G00',
        destination: 'G99',
        profileId: (JSON.parse(text(lacking)) as { id: string }).id,
        aircraftClass: 'light-piston',
      },
    });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain('usableFuel');
  });

  it('checks the weather of legs against the TAFs and gives the statistics', async () => {
    const client = await connect();
    const weather = JSON.parse(
      text(
        await client.callTool({
          name: ToolName.checkWeather,
          arguments: {
            legs: [
              {
                from: 'G11',
                to: 'G00',
                departAt: '2027-06-15T09:00:00Z',
                arriveAt: '2027-06-15T10:00:00Z',
              },
            ],
          },
        }),
      ),
    ) as { below: number; legs: { departure: { status: string }; arrival: { status: string } }[] };
    expect(weather.below).toBe(1);
    expect(weather.legs[0]?.departure.status).toBe('ok');
    expect(weather.legs[0]?.arrival.status).toBe('below');
    const neither = await client.callTool({ name: ToolName.checkWeather, arguments: {} });
    expect(neither.isError).toBe(true);
    const statistics = JSON.parse(
      text(await client.callTool({ name: ToolName.getPilotStatistics, arguments: {} })),
    ) as { flights: number; provenance: { kind: string } };
    expect(statistics.flights).toBe(3);
    expect(statistics.provenance.kind).toBe('sourced');
  });

  it('offers every tool of the plan with its input schema', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(Object.values(ToolName).sort());
    const generate = tools.find((tool) => tool.name === ToolName.generateCandidates);
    expect(generate?.inputSchema.required).toEqual(
      expect.arrayContaining(['topology', 'departure', 'stops', 'aircraftClass']),
    );
    expect(generate?.annotations?.readOnlyHint).toBe(true);
  });

  it('generates candidates with slim airports, then saves one', async () => {
    const client = await connect();
    const generated = JSON.parse(
      text(
        await client.callTool({
          name: ToolName.generateCandidates,
          arguments: {
            topology: 'radial-loop',
            departure: 'G55',
            stops: 3,
            aircraftClass: 'light-piston',
            seed: 'mcp',
          },
        }),
      ),
    ) as {
      request: object;
      candidates: { airports: { runways?: unknown; longestRunwayMeters: number }[] }[];
      provenance: { kind: string };
    };
    const first = generated.candidates[0]?.airports[0];
    expect(first?.runways).toBeUndefined();
    expect(first?.longestRunwayMeters).toBe(900);
    expect(generated.provenance.kind).toBe('calculated');

    const saved = await client.callTool({
      name: ToolName.saveTour,
      arguments: { name: 'MCP loop', request: generated.request, rank: 1 },
    });
    expect(saved.isError).toBeFalsy();
    const tour = JSON.parse(text(saved)) as { id: string; route: string[] };
    expect(tour).toMatchObject({ name: 'MCP loop', version: '1.0.0' });

    const listed = await client.callTool({
      name: ToolName.listTours,
      arguments: { query: 'loop' },
    });
    expect(JSON.parse(text(listed))).toMatchObject({ tours: [{ id: tour.id }] });

    const edited = await client.callTool({
      name: ToolName.editTour,
      arguments: { id: tour.id, edits: [{ kind: 'remove', index: 1 }] },
    });
    expect(edited.isError).toBeFalsy();
    const after = JSON.parse(text(edited)) as { route: string[]; version: string };
    expect(after.route).toHaveLength(tour.route.length - 1);
    expect(after.version).toBe('1.0.1');

    const exported = await client.callTool({
      name: ToolName.exportTour,
      arguments: { id: tour.id, format: 'xtour' },
    });
    const files = (JSON.parse(text(exported)) as { files: string[] }).files;
    expect(files[0]).toMatch(/mcp-loop\.xtour$/);
  });

  it('composes a hybrid of two candidates, saves it, and reads its warnings', async () => {
    const client = await connect();
    const generated = JSON.parse(
      text(
        await client.callTool({
          name: ToolName.generateCandidates,
          arguments: {
            topology: 'radial-loop',
            departure: 'G55',
            stops: 3,
            aircraftClass: 'light-piston',
            seed: 'mcp',
          },
        }),
      ),
    ) as { request: object };
    const sections = [
      { rank: 1, from: 0, to: 2 },
      { rank: 2, from: 2, to: 4 },
    ];
    const hybrid = await client.callTool({
      name: ToolName.composeHybrid,
      arguments: { request: generated.request, sections },
    });
    expect(hybrid.isError).toBeFalsy();
    const composed = JSON.parse(text(hybrid)) as {
      candidate: { airports: { runways?: unknown }[]; score: { total: number } };
      sources: { rank: number }[];
    };
    expect(composed.candidate.airports[0]?.runways).toBeUndefined();
    expect(composed.sources.map((source) => source.rank)).toEqual([1, 2]);

    const saved = await client.callTool({
      name: ToolName.saveHybridTour,
      arguments: { name: 'MCP hybrid', request: generated.request, sections },
    });
    expect(saved.isError).toBeFalsy();
    const tour = JSON.parse(text(saved)) as { id: string };
    const warnings = await client.callTool({
      name: ToolName.getRouteWarnings,
      arguments: { id: tour.id },
    });
    expect(JSON.parse(text(warnings))).toMatchObject({ id: tour.id, name: 'MCP hybrid' });
  });

  it('composes a hybrid from the candidates of two runs', async () => {
    const client = await connect();
    const run = async (seed: string) =>
      JSON.parse(
        text(
          await client.callTool({
            name: ToolName.generateCandidates,
            arguments: {
              topology: 'radial-loop',
              departure: 'G55',
              stops: 3,
              aircraftClass: 'light-piston',
              seed,
            },
          }),
        ),
      ) as { request: object };
    const own = await run('mcp');
    const other = await run('other');
    const hybrid = await client.callTool({
      name: ToolName.composeHybrid,
      arguments: {
        request: own.request,
        otherRequests: [other.request],
        sections: [
          { rank: 1, from: 0, to: 2 },
          { run: 1, rank: 1, from: 2, to: 4 },
        ],
      },
    });
    expect(hybrid.isError).toBeFalsy();
    const composed = JSON.parse(text(hybrid)) as { sources: { run: number; rank: number }[] };
    expect(composed.sources).toMatchObject([
      { run: 0, rank: 1 },
      { run: 1, rank: 1 },
    ]);
  });

  it('gives the presets, the logbook and the authoring guide', async () => {
    const client = await connect();
    const presets = JSON.parse(
      text(await client.callTool({ name: ToolName.getPresets, arguments: {} })),
    ) as { presets: { id: string }[] };
    expect(presets.presets.map((preset) => preset.id)).toContain('alaska-floats');
    const stats = JSON.parse(
      text(await client.callTool({ name: ToolName.getLogbookStats, arguments: {} })),
    ) as { visitedCount: number; logbookFlights: number };
    expect(stats).toMatchObject({ visitedCount: 2, logbookFlights: 3 });
    const guide = text(await client.callTool({ name: ToolName.authoringGuide, arguments: {} }));
    expect(guide).toContain('{{UKLL runways}}');
  });

  it('answers a bad request or an unknown airport with an error, not a crash', async () => {
    const client = await connect();
    const bad = await client.callTool({
      name: ToolName.generateCandidates,
      arguments: { topology: 'zigzag', departure: 'G55', stops: 3, aircraftClass: 'jet' },
    });
    expect(bad.isError).toBe(true);
    const unknown = await client.callTool({
      name: ToolName.getAirport,
      arguments: { ident: 'NONE' },
    });
    expect(unknown.isError).toBe(true);
    expect(text(unknown)).toContain('not-found');
  });

  it('lists the badges, none earned yet, hidden ones counted', async () => {
    const client = await connect();
    const listed = JSON.parse(
      text(await client.callTool({ name: ToolName.listBadges, arguments: {} })),
    ) as { badges: { id: string; level: number }[]; hiddenLeft: number };
    expect(listed.badges.some((badge) => badge.id === 'greaser')).toBe(true);
    expect(listed.badges.every((badge) => badge.level === 0)).toBe(true);
    expect(listed.hiddenLeft).toBeGreaterThan(0);
  });
});
