/** Commands, tool names and texts of the command line and its MCP server (M4). */

export const CliCommand = {
  mcp: 'mcp',
  catalog: 'catalog',
  importTours: 'import-tours',
  groupSeries: 'group-series',
  help: 'help',
} as const;

/**
 * Tools of the MCP server: the five of Phase 1 (plan, section 23.4) and the
 * tour tools of M5 (section 23.1). Deleting and importing stay in the UI.
 */
export const ToolName = {
  searchAirports: 'search_airports',
  getAirport: 'get_airport',
  listSceneryFolders: 'list_scenery_folders',
  generateCandidates: 'generate_candidates',
  surpriseMe: 'surprise_me',
  hundredDollarHamburger: 'hundred_dollar_hamburger',
  fieldFood: 'field_food',
  getAlternates: 'get_alternates',
  saveTour: 'save_tour',
  listTours: 'list_tours',
  getTour: 'get_tour',
  editTour: 'edit_tour',
  updateTour: 'update_tour',
  copyTour: 'copy_tour',
  reverseTour: 'reverse_tour',
  exportTour: 'export_tour',
  ivaoFlightPlan: 'ivao_flight_plan',
  nameWaypoints: 'name_waypoints',
  importLnmpln: 'import_lnmpln',
  previewPlanFolder: 'preview_plan_folder',
  importPlanFolder: 'import_plan_folder',
  checkTour: 'check_tour',
  previewGrandTour: 'preview_grand_tour',
  createGrandTour: 'create_grand_tour',
  listGrandTours: 'list_grand_tours',
  getGrandTour: 'get_grand_tour',
  replanGrandTour: 'replan_grand_tour',
  exportGrandTour: 'export_grand_tour',
  previewSeries: 'preview_series',
  createSeries: 'create_series',
  listSeries: 'list_series',
  getSeries: 'get_series',
  moreSeries: 'more_series',
  addToSeries: 'add_to_series',
  applySeriesRules: 'apply_series_rules',
  listSeriesPresets: 'list_series_presets',
  listEvents: 'list_events',
  addEvent: 'add_event',
  removeEvent: 'remove_event',
  planFlyIn: 'plan_fly_in',
  searchAirlines: 'search_airlines',
  refreshAirlines: 'refresh_airlines',
  importSchedules: 'import_schedules',
  airlineNetwork: 'airline_network',
  planAirlineTour: 'plan_airline_tour',
  listAircraftProfiles: 'list_aircraft_profiles',
  listAwards: 'list_awards',
  listCyclingEditions: 'list_cycling_editions',
  previewCyclingTour: 'preview_cycling_tour',
  createCyclingTour: 'create_cycling_tour',
  createCyclingWeeks: 'create_cycling_weeks',
  listBadges: 'list_badges',
  importTimetable: 'import_timetable',
  listTimetables: 'list_timetables',
  importAircraftProfile: 'import_aircraft_profile',
  saveAircraftProfile: 'save_aircraft_profile',
  removeAircraftProfile: 'remove_aircraft_profile',
  planFerry: 'plan_ferry',
  saveFerry: 'save_ferry',
  exportSeries: 'export_series',
  planIfrRoutes: 'plan_ifr_routes',
  clearIfrRoutes: 'clear_ifr_routes',
  composeHybrid: 'compose_hybrid',
  saveHybridTour: 'save_hybrid_tour',
  getPresets: 'get_presets',
  getRouteWarnings: 'get_route_warnings',
  getLogbookStats: 'get_logbook_stats',
  getPilotStatistics: 'get_pilot_statistics',
  checkWeather: 'check_weather',
  authoringGuide: 'authoring_guide',
  listCustomsCountries: 'list_customs_countries',
} as const;

/**
 * authoring_guide: how a tour is made ready to share (plan, section 23.1,
 * "authoring help"). Facts come from the tools, never from this text.
 */
export const AuthoringGuide = `Making a tour ready to share in a catalog:

1. Route. Start from generate_candidates, surprise_me, hundred_dollar_hamburger or a series; join pieces of several
   candidates with compose_hybrid and save_hybrid_tour; change stops with edit_tour.
   get_route_warnings and check_tour list what to look at.
2. Name, description, tags and author (update_tour: name, description, tags, authorName).
   The author name is how the licence credits them; ask the user, never invent one.
3. Briefings (update_tour: briefings for the tour, legs[].briefing for a leg), Markdown by
   language code. Write airport facts as references the reader's application fills in
   from its own database, never as numbers: {{UKLL}} for the name, {{UKLL elevation}},
   {{UKLL runways}}, {{UKLL frequencies}}. Write in each language the user asks for.
4. Rules (update_tour: rules for the tour, legs[].rules for a leg): order of legs,
   diversions, VFR or IFR, altitude band, touchdown rate, speed below a level. Only
   rules the user asked for; check_tour says when a leg cannot meet one.
5. Scenery (update_tour: scenery): name, https link, airport ident and whether it is
   payware or required. Only scenery the user names, with links they give or that you
   can show come from the scenery's own page.
6. Planned date (update_tour: plannedAt) when daylight matters; times are recalculated.
7. check_tour until it shows no problems, then export_tour with format xtour for the
   catalog. A tour in closed airspace (Ukraine) stays marked simulation only.`;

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
  import-tours <folder> [--data <dir>] [--only <a,b>] [--limit <n>]
         [--msfs-only] [--report <file>]
         Import downloaded community tours: one folder each, with the
         author's plan files and a meta.json that names the original, its
         author and terms. Each tour credits its author and keeps the
         author's cover. --data puts the tours in another data folder's
         library (try it there first); --msfs-only also downloads made
         for MSFS only. A second run imports only what is new.
  group-series [--data <dir>] [--skip <text>]... [--dry-run]
         Join the library's tours that are parts of one series ("Title
         (2/6)", "Title Part 2", "Title Stage 6-10") into grand tours, one
         stage per part, flown in the order their ends join. --skip leaves
         out series whose title holds the text; --dry-run only lists them.
         Tours already in a grand tour are left out. Without --data, close
         the application first.
  help   Show this text.`;

export const Instructions =
  'Plans tours for X-Plane 12 from the airports X-Plane itself uses. Search airports, ' +
  'generate route candidates for an aircraft class (seeded: the same request, seed and ' +
  'plannedAt give the same routes), or let surprise_me draw one, look up alternates, save a chosen candidate as a ' +
  'tour, then list, edit (add, remove, move, replace stops), copy and export tours ' +
  '(X-Plane FMS plans or a .xtour package). ' +
  'A grand tour (preview_grand_tour, then create_grand_tour) visits every matching airport ' +
  'of a country or region in stages, each a tour of its own; get_grand_tour shows progress, ' +
  'export_grand_tour writes it as one .xtour package. ' +
  'A series (preview_series, then create_series with the indexes to keep) makes many tours ' +
  'from one template: an area (countries, or a base and radius), a shape and a stop surface. ' +
  'compose_hybrid joins pieces of several candidates; save_hybrid_tour saves it. ' +
  'get_presets lists ready requests, get_logbook_stats the airports already visited ' +
  '(for avoided), authoring_guide how to make a tour ready to share. ' +
  'list_scenery_folders shows the airports of scenery the pilot has downloaded but not ' +
  'installed; routes prefer them (folderScenery). Whatever sceneryToInstall lists must be ' +
  'installed before the flight: say which pack, and never call it installed. ' +
  'Report every leg with its alternates and warnings. Never invent airports, ' +
  'frequencies, procedures or NOTAMs: only what the tools return. Tours in closed ' +
  'airspace (for example Ukraine) are for the simulator only; say so.';
