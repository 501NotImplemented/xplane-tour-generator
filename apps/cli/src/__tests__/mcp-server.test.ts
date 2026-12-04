import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { TourApi, TourStore, type AirportSource } from '@xtour/api';
import type { AirportDetail, AirportSummary, GeneratorAirport } from '@xtour/core';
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

let directory: string | undefined;
afterEach(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function connect() {
  directory = await mkdtemp(path.join(os.tmpdir(), 'xtour-mcp-'));
  const api = new TourApi({
    airports: source,
    tours: new TourStore(directory),
    now: () => new Date('2027-06-15T06:00:00.000Z'),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createMcpServer(api).connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  return client;
}

const text = (result: Awaited<ReturnType<Client['callTool']>>): string =>
  (result.content as { type: string; text: string }[])[0]?.text ?? '';

describe('MCP server', () => {
  it('offers the five tools of the plan with their input schemas', async () => {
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
    expect(JSON.parse(text(saved))).toMatchObject({ name: 'MCP loop' });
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
});
