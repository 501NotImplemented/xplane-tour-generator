/** Commands, tool names and texts of the command line and its MCP server (M4). */

export const CliCommand = {
  mcp: 'mcp',
  catalog: 'catalog',
  help: 'help',
} as const;

/**
 * Tools of the MCP server: the five of Phase 1 (plan, section 23.4) and the
 * tour tools of M5 (section 23.1). Deleting and importing stay in the UI.
 */
export const ToolName = {
  searchAirports: 'search_airports',
  getAirport: 'get_airport',
  generateCandidates: 'generate_candidates',
  surpriseMe: 'surprise_me',
  getAlternates: 'get_alternates',
  saveTour: 'save_tour',
  listTours: 'list_tours',
  getTour: 'get_tour',
  editTour: 'edit_tour',
  updateTour: 'update_tour',
  copyTour: 'copy_tour',
  reverseTour: 'reverse_tour',
  exportTour: 'export_tour',
  importLnmpln: 'import_lnmpln',
  checkTour: 'check_tour',
  previewGrandTour: 'preview_grand_tour',
  createGrandTour: 'create_grand_tour',
  listGrandTours: 'list_grand_tours',
  getGrandTour: 'get_grand_tour',
  replanGrandTour: 'replan_grand_tour',
  previewSeries: 'preview_series',
  createSeries: 'create_series',
  listSeries: 'list_series',
  getSeries: 'get_series',
  moreSeries: 'more_series',
  addToSeries: 'add_to_series',
  applySeriesRules: 'apply_series_rules',
  exportSeries: 'export_series',
  planIfrRoutes: 'plan_ifr_routes',
  clearIfrRoutes: 'clear_ifr_routes',
} as const;

/** Folder of `.xtour` packages export_tour writes, in the data folder. */
export const ExportFolder = 'exports';

export const McpServerName = 'xplane-tour-generator';

export const Usage = `Usage: xtg <command>

Commands:
  mcp    Run the MCP server on standard input and output, for Claude Code
         and other MCP clients. It reads the airport database the
         application keeps; start the application once to build it.
  catalog <folder> [--name <name>] [--check]
         Build <folder>/index.json from the .xtour packages under
         <folder>/tours, for a tour catalog repository. Fails when a
         package has a problem; with --check, also when the committed
         index is not the one the packages give (for the catalog's CI).
  help   Show this text.`;

export const Instructions =
  'Plans tours for X-Plane 12 from the airports X-Plane itself uses. Search airports, ' +
  'generate route candidates for an aircraft class (seeded: the same request, seed and ' +
  'plannedAt give the same routes), or let surprise_me draw one, look up alternates, save a chosen candidate as a ' +
  'tour, then list, edit (add, remove, move, replace stops), copy and export tours ' +
  '(X-Plane FMS plans or a .xtour package). ' +
  'A grand tour (preview_grand_tour, then create_grand_tour) visits every matching airport ' +
  'of a country or region in stages, each a tour of its own; get_grand_tour shows progress. ' +
  'A series (preview_series, then create_series with the indexes to keep) makes many tours ' +
  'from one template: an area (countries, or a base and radius), a shape and a stop surface. ' +
  'Report every leg with its alternates and warnings. Never invent airports, ' +
  'frequencies, procedures or NOTAMs: only what the tools return. Tours in closed ' +
  'airspace (for example Ukraine) are for the simulator only; say so.';
