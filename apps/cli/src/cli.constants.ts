/** Commands, tool names and texts of the command line and its MCP server (M4). */

export const CliCommand = {
  mcp: 'mcp',
  help: 'help',
} as const;

/** The five tools of the minimal MCP server (plan, section 23.4, Phase 1). */
export const ToolName = {
  searchAirports: 'search_airports',
  getAirport: 'get_airport',
  generateCandidates: 'generate_candidates',
  getAlternates: 'get_alternates',
  saveTour: 'save_tour',
} as const;

export const McpServerName = 'xplane-tour-generator';

export const Usage = `Usage: xtg <command>

Commands:
  mcp    Run the MCP server on standard input and output, for Claude Code
         and other MCP clients. It reads the airport database the
         application keeps; start the application once to build it.
  help   Show this text.`;

export const Instructions =
  'Plans tours for X-Plane 12 from the airports X-Plane itself uses. Search airports, ' +
  'generate route candidates for an aircraft class (seeded: the same request, seed and ' +
  'plannedAt give the same routes), look up alternates, and save a chosen candidate. ' +
  'Report every leg with its alternates and warnings. Never invent airports, ' +
  'frequencies, procedures or NOTAMs: only what the tools return. Tours in closed ' +
  'airspace (for example Ukraine) are for the simulator only; say so.';
