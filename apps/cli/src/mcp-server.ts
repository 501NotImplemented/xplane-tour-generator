/**
 * The minimal MCP server (plan, section 23.1; milestone M4): the five tools
 * of Phase 1 over the application API, for Claude Code and other MCP
 * clients. Tool inputs are the API's own Zod schemas, so a model is held to
 * the same rules as the UI; results are JSON with their provenance.
 *
 * Candidates are sent with slim airports (no runway lists): the model needs
 * names, places and status, and every token of a long route counts.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  ApiError,
  GenerateCandidatesInput,
  GetAirportInput,
  GetAlternatesInput,
  SaveTourInput,
  SearchAirportsInput,
  type GenerateCandidatesResult,
  type TourApi,
} from '@xtour/api';
import { Application, type GeneratorAirport, type RouteCandidate } from '@xtour/core';
import { Instructions, McpServerName, ToolName } from './cli.constants';

const reading = { readOnlyHint: true, openWorldHint: false } as const;

export function createMcpServer(api: TourApi): McpServer {
  const server = new McpServer(
    { name: McpServerName, version: Application.version },
    { instructions: Instructions },
  );

  server.registerTool(
    ToolName.searchAirports,
    {
      title: 'Search airports',
      description:
        'Airports X-Plane uses, by words (ident, IATA, name, city) and filters. Up to 50 results.',
      inputSchema: SearchAirportsInput,
      annotations: reading,
    },
    (input) => answer(() => api.searchAirports(input)),
  );

  server.registerTool(
    ToolName.getAirport,
    {
      title: 'Get airport',
      description: 'Details of one airport: names, place, elevation, runways, frequencies, status.',
      inputSchema: GetAirportInput,
      annotations: reading,
    },
    (input) => answer(() => api.getAirport(input)),
  );

  server.registerTool(
    ToolName.generateCandidates,
    {
      title: 'Generate route candidates',
      description:
        'Point-to-point or loop routes for an aircraft class, best first, with legs (times ' +
        'in UTC, true and magnetic courses), alternates per leg, warnings and the score ' +
        'with its parts. The returned request (seed, plannedAt) makes the same routes again.',
      inputSchema: GenerateCandidatesInput,
      annotations: reading,
    },
    (input) => answer(() => slim(api.generateCandidates(input))),
  );

  server.registerTool(
    ToolName.getAlternates,
    {
      title: 'Get alternates',
      description:
        'Alternate aerodromes near an airport for an aircraft class, closest first, with ' +
        'distance and true and magnetic bearing; the same rules as the route generator.',
      inputSchema: GetAlternatesInput,
      annotations: reading,
    },
    (input) => answer(() => api.getAlternates(input)),
  );

  server.registerTool(
    ToolName.saveTour,
    {
      title: 'Save tour',
      description:
        'Saves candidate number `rank` of a request as a new tour file; never overwrites. ' +
        'Pass the request exactly as generate_candidates returned it.',
      inputSchema: SaveTourInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) => {
      try {
        const saved = await api.saveTour(input);
        return json({
          file: saved.file,
          name: saved.tour.name,
          savedAt: saved.tour.savedAt,
          route: saved.tour.candidate.airports.map((airport) => airport.ident),
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  return server;
}

function answer(work: () => unknown): CallToolResult {
  try {
    return json(work());
  } catch (error) {
    return failure(error);
  }
}

function json(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

function failure(error: unknown): CallToolResult {
  const message =
    error instanceof ApiError
      ? `${error.code}: ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** An airport of a route without its runway list; the longest runway instead. */
export function slimAirport(airport: GeneratorAirport) {
  const { runways, ...rest } = airport;
  return {
    ...rest,
    longestRunwayMeters: runways.reduce(
      (longest, runway) => Math.max(longest, runway.lengthMeters),
      0,
    ),
  };
}

export function slim(result: GenerateCandidatesResult) {
  return {
    ...result,
    candidates: result.candidates.map((candidate: RouteCandidate) => ({
      ...candidate,
      airports: candidate.airports.map(slimAirport),
    })),
  };
}
