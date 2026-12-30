/**
 * The MCP server (plan, section 23.1): the five tools of Phase 1 (M4) and
 * the tour tools of M5 over the application API, for Claude Code and other
 * MCP clients. Tool inputs are the API's own Zod schemas, so a model is held to
 * the same rules as the UI; results are JSON with their provenance.
 *
 * Candidates are sent with slim airports (no runway lists): the model needs
 * names, places and status, and every token of a long route counts.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  ApiError,
  ApiLimit,
  ComposeHybridInput,
  CopyTourInput,
  SaveHybridTourInput,
  CreateGrandTourInput,
  GrandTourIdInput,
  AddEventInput,
  EventIdInput,
  PlanFlyInInput,
  SearchAirlinesInput,
  AirlineNetworkInput,
  AirlineTourInput,
  ImportTimetableInput,
  RefreshAirlinesInput,
  ImportSchedulesInput,
  GrandTourRequestInput,
  ReplanGrandTourInput,
  AddToSeriesInput,
  ApplySeriesRulesInput,
  CreateSeriesInput,
  MoreSeriesInput,
  PreviewSeriesInput,
  SeriesIdInput,
  ImportLnmplnInput,
  LegInput,
  ImportPlanFolderInput,
  PlanIfrRoutesInput,
  CyclingTourInput,
  ReverseTourInput,
  EditTourInput,
  GenerateCandidatesInput,
  GetAirportInput,
  GetAlternatesInput,
  ListToursInput,
  SaveTourInput,
  SearchAirportsInput,
  SurpriseInput,
  HamburgerInput,
  FieldFoodInput,
  TourIdInput,
  UpdateTourInput,
  type GenerateCandidatesResult,
  type HybridResult,
  type SeriesPreview,
  SaveAircraftProfileInput,
  PlanFerryInput,
  CheckWeatherInput,
  SaveFerryInput,
  AircraftProfileIdInput,
  MaxLnmPerfLength,
  type SceneryFoldersResult,
  type TourApi,
} from '@xtour/api';
import {
  Application,
  customsCoverage,
  PlanFileMaxBytes,
  planFileText,
  TourLimit,
  type GeneratorAirport,
  SeriesPresets,
  type GrandTourView,
  type RouteCandidate,
  type Tour,
} from '@xtour/core';
import { AuthoringGuide, Instructions, McpServerName, ToolName } from './cli.constants';

const reading = { readOnlyHint: true, openWorldHint: false } as const;
const writing = { readOnlyHint: false, destructiveHint: false, idempotentHint: false } as const;

const SceneryFoldersInput = z.object({
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .optional()
    .describe('ISO alpha-2 codes; absent: every country'),
  offset: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Airports to skip: nextOffset of the answer before.'),
});
type SceneryFoldersInput = Partial<z.infer<typeof SceneryFoldersInput>>;

const ExportFormat = { fms: 'fms', lnmpln: 'lnmpln', xtour: 'xtour' } as const;
const ExportTourInput = TourIdInput.extend({
  format: z
    .enum([ExportFormat.fms, ExportFormat.lnmpln, ExportFormat.xtour])
    .describe(
      "fms: one X-Plane flight plan per leg into X-Plane's Output/FMS plans; " +
        "lnmpln: one Little Navmap plan per leg into Little Navmap's plan folder; " +
        'xtour: the tour as a .xtour package in the exports folder',
    ),
});
/** A folder on disk only: the tools read it themselves. */
const PlanFolderToolInput = ImportPlanFolderInput.omit({ files: true, name: true }).extend({
  folder: z.string().min(1).describe('The folder of flight plans, a whole path on disk'),
});
const ImportLnmplnFilesInput = ImportLnmplnInput.omit({ plans: true }).extend({
  files: z
    .array(z.string().min(1).max(ApiLimit.maxFileNameLength))
    .min(1)
    .max(TourLimit.maxStops)
    .describe(
      'Paths of .lnmpln, .fms, .gpx or MSFS .pln files, one leg each, in the order they are flown',
    ),
});

export interface McpServerOptions {
  /** Where export_tour puts `.xtour` packages. */
  readonly exportFolder?: string;
}

export function createMcpServer(api: TourApi, options: McpServerOptions = {}): McpServer {
  const server = new McpServer(
    { name: McpServerName, version: Application.version },
    { instructions: Instructions },
  );

  server.registerTool(
    ToolName.searchAirports,
    {
      title: 'Search airports',
      description:
        'Airports X-Plane uses, by words (ident, IATA, name, city) and filters. Up to 50 results. ' +
        'sceneryFolder: a pack for it waits in a scenery folder; notInXPlane: X-Plane does not ' +
        'have it until that pack is installed.' +
        ' Example: {"query":"Lviv","countries":["UA"],"limit":5}.',
      inputSchema: SearchAirportsInput,
      annotations: reading,
    },
    (input) => answer(() => api.searchAirports(input)),
  );

  server.registerTool(
    ToolName.getAirport,
    {
      title: 'Get airport',
      description:
        'Details of one airport: names, place, elevation, runways, frequencies, status, and the ' +
        'scenery packs that have it (kind custom: installed; available: in a scenery folder, ' +
        'not installed).',
      inputSchema: GetAirportInput,
      annotations: reading,
    },
    (input) => answer(() => api.getAirport(input)),
  );

  server.registerTool(
    ToolName.listSceneryFolders,
    {
      title: 'List scenery folders',
      description:
        'The folders of scenery the pilot has downloaded but not installed, as the application ' +
        'last read them: each airport still to install with its packs (notInXPlane: X-Plane ' +
        'lacks the airport until then), how many are installed already, and the files that ' +
        'could not be read, with the reason. nextOffset: there are more, ask again with it ' +
        'as offset. The pilot chooses and re-reads folders in the application ' +
        '(Settings). Example: {"countries":["US"]}.',
      inputSchema: SceneryFoldersInput,
      annotations: reading,
    },
    (input) => answer(() => slimSceneryFolders(api.sceneryFolders(), input)),
  );

  server.registerTool(
    ToolName.generateCandidates,
    {
      title: 'Generate route candidates',
      description:
        'Point-to-point, loop or hub-and-spoke routes for an aircraft class, best first, ' +
        'with legs (times ' +
        'in UTC, true and magnetic courses), alternates per leg, warnings and the score ' +
        'with its parts. The returned request (seed, plannedAt) makes the same routes again. ' +
        'sceneryToInstall: packs waiting in a scenery folder that the pilot must install ' +
        'before flying there.' +
        ' Example, a VFR loop from Lviv in a C172: {"topology":"radial-loop","departure":"UKLL","stops":4,"aircraftClass":"light-piston","countries":["UA"],"plannedAt":"2027-06-01T07:00:00Z"}; show the pilot the candidates, then save_tour with the returned request and the rank they pick.',
      inputSchema: GenerateCandidatesInput,
      annotations: reading,
    },
    (input) => answer(() => slim(api.generateCandidates(input))),
  );

  server.registerTool(
    ToolName.surpriseMe,
    {
      title: 'Surprise me',
      description:
        'Draws a route the pilot did not plan: its shape (point-to-point, loop or ' +
        'hub-and-spoke), the base when none is given, the stops and the destination, within ' +
        'the aircraft class and countries given, then returns the candidates as ' +
        'generate_candidates does. The returned request makes the same routes again and is ' +
        'what save_tour takes.' +
        ' Example: {"aircraftClass":"stol","countries":["NO"]}.',
      inputSchema: SurpriseInput,
      annotations: reading,
    },
    (input) => answer(() => slim(api.surprise(input))),
  );

  server.registerTool(
    ToolName.hundredDollarHamburger,
    {
      title: '$100 hamburger',
      description:
        'Out to a nearby field for lunch and back the same day: from the home airport, ' +
        'candidates of two legs, each to another field, each way within the reach of the ' +
        '"$100 Hamburger" badge (100 NM, less for a class with shorter legs). Returns the ' +
        'candidates as generate_candidates does; the returned request is what save_tour takes.' +
        ' Example: {"departure":"UKLL","aircraftClass":"light-piston"}.',
      inputSchema: HamburgerInput,
      annotations: reading,
    },
    (input) => answer(() => slim(api.hamburger(input))),
  );

  server.registerTool(
    ToolName.fieldFood,
    {
      title: 'Places to eat at a field',
      description:
        'Named restaurants, cafés, fast food, pubs and beer gardens within 2 km of each field, ' +
        'nearest first, from OpenStreetMap (ODbL) through the Overpass API; onField means within ' +
        '600 m. Only what OpenStreetMap knows: no opening hours are checked, say so. Asked ' +
        'one field at a time (Overpass can take 30 s a field). Use it on the turn fields of ' +
        'hundred_dollar_hamburger. Example: {"idents":["EDFE","EDFZ"],"language":"de"}.',
      inputSchema: FieldFoodInput,
      annotations: { ...reading, openWorldHint: true },
    },
    (input) => answerLater(() => api.fieldFood(input)),
  );

  server.registerTool(
    ToolName.composeHybrid,
    {
      title: 'Compose a hybrid',
      description:
        'Joins pieces of candidates into one route (Hybrid Tour Builder): each piece is a ' +
        'candidate rank and the indexes of its first and last airport (0 is the departure). ' +
        'Pieces may come from other runs of the same aircraft class: list their requests in ' +
        'otherRequests and give the piece run 1, 2, … (0 or none is request). Pieces that ' +
        'do not meet are joined by a direct leg, a loop comes back to its base. Returns the ' +
        'route built and scored like the candidates of request, notes on joins and repeated ' +
        'stops, and the scores of the candidates used, to compare. Pass every request ' +
        'exactly as generate_candidates returned it.' +
        ' Example, airports 0-3 of candidate 1 and then 2-5 of candidate 2 of a second run: {"request":<run 0>,"otherRequests":[<run 1>],"sections":[{"rank":1,"from":0,"to":3},{"run":1,"rank":2,"from":2,"to":5}]}.',
      inputSchema: ComposeHybridInput,
      annotations: reading,
    },
    (input) => answer(() => slimHybrid(api.composeHybrid(input))),
  );

  server.registerTool(
    ToolName.saveHybridTour,
    {
      title: 'Save a hybrid tour',
      description:
        'Saves the route compose_hybrid gives for the same requests and pieces as a new ' +
        'tour; never overwrites. The tour remembers its pieces and the other runs.',
      inputSchema: SaveHybridTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => brief((await api.saveHybridTour(input)).tour)),
  );

  server.registerTool(
    ToolName.getPresets,
    {
      title: 'Get presets',
      description:
        'The built-in test tours as generation requests (Alaska in winter and on floats, ' +
        'Ukrainian An-2 airfields, around Frankfurt): to run as they are or to adapt.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answer(() => api.getPresets()),
  );

  server.registerTool(
    ToolName.getRouteWarnings,
    {
      title: 'Get route warnings',
      description:
        "A saved tour's route warnings: legs without alternates, legs too long or too " +
        'short for the aircraft, VFR legs after dark, hubs, closed or military airports, ' +
        'simulation-only airspace. Each warning names its leg (from 0) or airport.',
      inputSchema: TourIdInput,
      annotations: reading,
    },
    (input) => answerLater(() => api.routeWarnings(input)),
  );

  server.registerTool(
    ToolName.getLogbookStats,
    {
      title: 'Get logbook stats',
      description:
        "Airports the pilot has visited (X-Plane's logbooks and flights the application " +
        'recorded), their number, the last landing and the logbook lines. Pass visited as ' +
        "avoided to generate_candidates for 'only airports I have not been to'.",
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(() => api.logbookStats()),
  );

  server.registerTool(
    ToolName.getPilotStatistics,
    {
      title: 'Get pilot statistics',
      description:
        "The pilot's flying in numbers, from X-Plane's logbooks and the flights the application " +
        'recorded (a flight in both counted once): flights, hours, landings, distance (NM), ' +
        'airports, countries and regions, by aircraft and by year, the longest flight, the first ' +
        'flight, every place and route flown, and how many flights came from each source. Use it ' +
        'for "how much have I flown", "which countries are left", or to pick a new region.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(() => api.pilotStatistics()),
  );

  server.registerTool(
    ToolName.checkWeather,
    {
      title: 'Check the weather of a tour',
      description:
        "Each leg's departure and arrival against the TAFs (aviationweather.gov) at the planned " +
        'times, sampled 30 min either side, against VFR minima (5 km, 1000 ft) or IFR minima ' +
        '(0.8 km, 200 ft). Per airport a status: ok, marginal (VFR only: under 8 km or 3000 ft), ' +
        'below, temporary-below (a TEMPO or PROB spell below), no-forecast (beyond the TAF) or ' +
        'no-taf; totals below, caution and unknown. A forecast, not a briefing: say so. Give ' +
        'tourId for a saved tour, or legs with ' +
        'times, for example a candidate of generate_candidates: {"legs":[{"from":"EGLL",' +
        '"to":"EHAM","departAt":"2027-05-01T09:00:00Z","arriveAt":"2027-05-01T10:10:00Z"}],' +
        '"visualRules":false}. TAFs reach about 30 hours ahead.',
      inputSchema: CheckWeatherInput,
      annotations: { ...reading, openWorldHint: true },
    },
    (input) => answerLater(() => api.checkWeather(input)),
  );

  server.registerTool(
    ToolName.authoringGuide,
    {
      title: 'Authoring guide',
      description:
        'How to make a tour ready to share: name and author, briefings with airport ' +
        'fact references, rules, scenery, the check before publishing and the export.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => json({ guide: AuthoringGuide }),
  );

  server.registerTool(
    ToolName.listCustomsCountries,
    {
      title: 'List customs countries',
      description:
        'What the "clear customs" rule (clearCustoms) knows: the Schengen members with the ' +
        'day their air borders opened, and the countries with a list of airports of entry, ' +
        'each with its source. A border leg to a country not listed is not covered.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => json(customsCoverage()),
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
        'Saves candidate number `rank` of a request as a new tour in the library; never ' +
        'overwrites. Pass the request exactly as generate_candidates returned it.' +
        ' Example: {"name":"Lviv loop","request":<the request generate_candidates returned>,"rank":2,"tags":["vfr"]}.',
      inputSchema: SaveTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => brief((await api.saveTour(input)).tour)),
  );

  server.registerTool(
    ToolName.listTours,
    {
      title: 'List tours',
      description:
        'Tours in the library (favorites first, then the latest changed), with their route ' +
        'idents, length and status. Filter by words, tag, favorite or status.',
      inputSchema: ListToursInput,
      annotations: reading,
    },
    (input) => answerLater(() => api.listTours(input)),
  );

  server.registerTool(
    ToolName.getTour,
    {
      title: 'Get tour',
      description:
        'A whole tour: stops, legs (UTC times, courses, alternates), rules, warnings, ' +
        'score and provenance; sceneryToInstall: packs to install before the flight.',
      inputSchema: TourIdInput,
      annotations: reading,
    },
    (input) =>
      answerLater(async () => {
        const { tour, ...rest } = await api.getTour(input);
        return { ...tour, ...rest };
      }),
  );

  server.registerTool(
    ToolName.editTour,
    {
      title: 'Edit tour route',
      description:
        'Adds, removes, moves or replaces stops of a tour; legs, times, alternates, ' +
        'warnings and score are worked out again. The version replaced is kept in the ' +
        "library's history. A flown leg keeps its result when the edit only moves it; " +
        'droppedResults counts the flown legs whose results the edit dropped (legs it removed, ' +
        'split or joined).' +
        ' Example, add UKLI before the third airport: {"id":"<tour id>","edits":[{"kind":"add","index":2,"ident":"UKLI"}]}.',
      inputSchema: EditTourInput,
      annotations: writing,
    },
    (input) =>
      answerLater(async () => {
        const { tour, droppedResults } = await api.editTour(input);
        return { ...brief(tour), droppedResults };
      }),
  );

  server.registerTool(
    ToolName.updateTour,
    {
      title: 'Update tour',
      description:
        'Changes name, description, tags, favorite or the planned departure (times are ' +
        'worked out again), the rules, briefings and the scenery the tour recommends or ' +
        'requires. The version replaced is kept in the history.',
      inputSchema: UpdateTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => brief((await api.updateTour(input)).tour)),
  );

  server.registerTool(
    ToolName.copyTour,
    {
      title: 'Copy tour',
      description: 'A copy of a tour under a new id, for a variant; the original stays.',
      inputSchema: CopyTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => brief((await api.copyTour(input)).tour)),
  );

  server.registerTool(
    ToolName.reverseTour,
    {
      title: 'Reverse tour',
      description:
        'A new tour flying the same stops the other way round, recalculated, with its own ' +
        'progress; leg rules that do not depend on the direction come along. The original stays.',
      inputSchema: ReverseTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => brief((await api.reverseTour(input)).tour)),
  );

  server.registerTool(
    ToolName.importLnmpln,
    {
      title: 'Import flight plans',
      description:
        'A new tour from flight plan files, one leg each, flown in the order given: Little ' +
        'Navmap .lnmpln, X-Plane .fms, Microsoft Flight Simulator .pln or GPX (a route, waypoints or a track, whose ends are ' +
        'taken as the nearest airports). Every airport must be in the database; the route ' +
        'is worked out again and the points ' +
        "between the airports become the legs' waypoints. Plans that do not join up get a leg " +
        'between them, listed as a warning.',
      inputSchema: ImportLnmplnFilesInput,
      annotations: writing,
    },
    (input) =>
      answerLater(async () => {
        const plans = await Promise.all(
          input.files.map(async (file) => {
            if ((await stat(file)).size > PlanFileMaxBytes)
              throw new Error(`${file} is larger than a flight plan.`);
            return { name: path.basename(file), text: planFileText(await readFile(file)) };
          }),
        );
        const result = await api.importLnmpln({
          aircraftClass: input.aircraftClass,
          plans,
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.plannedAt === undefined ? {} : { plannedAt: input.plannedAt }),
          ...(input.splitAtAirports === undefined
            ? {}
            : { splitAtAirports: input.splitAtAirports }),
        });
        return { tour: brief(result.tour), warnings: result.warnings };
      }),
  );

  server.registerTool(
    ToolName.listCyclingEditions,
    {
      title: 'List cycling race editions',
      description:
        "Cycling race editions the app has: the grand tours (Tour de France, Giro d'Italia, " +
        'Vuelta a España), the stage races and one-day races of the UCI World Tour 2026 ' +
        '(Paris–Roubaix, Ronde van Vlaanderen, Milano–Sanremo…), and Milano–Torino and ' +
        'Paris–Tours. Each with its format (grand-tour, stage-race, one-day), the source and ' +
        'the day it was read, stages with date, start and finish towns, kind, length and ' +
        "climbs, and the rest days. A one-day race is one stage; its climbs are the course's " +
        'climbs, cobbled and gravel sectors and towns, approximate. Never add a stage or a ' +
        'point that is not listed.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(async () => api.listCyclingEditions()),
  );

  server.registerTool(
    ToolName.previewCyclingTour,
    {
      title: 'Preview a cycling race tour',
      description:
        'The legs of a race edition for an aircraft class, nothing saved: each stage from the ' +
        'airport nearest the start town to the one nearest the finish (installed scenery ' +
        'preferred), transfer legs between stages, the climbs to pass, and the stages left ' +
        'out because no airport is near. A one-day race is one flight over the points of its ' +
        'course; with landings: true, a tour that lands at the fields along it.',
      inputSchema: CyclingTourInput,
      annotations: reading,
    },
    (input) => answerLater(async () => api.previewCyclingTour(input)),
  );

  server.registerTool(
    ToolName.createCyclingTour,
    {
      title: 'Make a cycling race tour',
      description:
        'Saves the tour of preview_cycling_tour to the library: one leg per stage, transfers ' +
        "marked as positioning, each stage's climbs as points the recorder checks, the stage " +
        'in the leg briefing.',
      inputSchema: CyclingTourInput,
      annotations: writing,
    },
    (input) =>
      answerLater(async () => {
        const { tour } = await api.createCyclingTour(input);
        return brief(tour);
      }),
  );

  server.registerTool(
    ToolName.createCyclingWeeks,
    {
      title: 'Make a cycling race tour by week',
      description:
        'As create_cycling_tour, but one tour per race week (a rest day ends a week, a ' +
        'transfer goes with the stage it leads to), each planned a week after the one ' +
        'before, kept together as a grand tour of those tours. Returns the grand tour.',
      inputSchema: CyclingTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => api.createCyclingWeeks(input)),
  );

  server.registerTool(
    ToolName.previewPlanFolder,
    {
      title: 'Preview a tour from a folder of plans',
      description:
        'What the tours of a folder of flight plans the pilot put together would be, nothing ' +
        'saved: the folder is one tour, each folder in it another. Legs are put in the order ' +
        'flown by their airports (then by when the plans were saved, then by name); plans ' +
        'that do not join up (gaps), legs planned twice, files skipped, the aircraft type the ' +
        'plans name and its class, legs the logbooks have flown already, and the tour made ' +
        'of the folder before. Ask the pilot for a name when the suggested one says little.',
      inputSchema: PlanFolderToolInput.omit({ tours: true }),
      annotations: reading,
    },
    (input) => answerLater(async () => api.previewPlanFolder(input)),
  );

  server.registerTool(
    ToolName.importPlanFolder,
    {
      title: 'Import a tour from a folder of plans',
      description:
        'Makes the tours of a folder of flight plans (see preview_plan_folder), or updates ' +
        'the tour made of the folder before, keeping its flown legs. Each tour may be given ' +
        "a name, the legs' order (ids from the preview), the aircraft class or profile; " +
        'legs added between plans that do not join are positioning legs, and legs the ' +
        'logbooks have flown already are marked flown, unless switched off.',
      inputSchema: PlanFolderToolInput,
      annotations: writing,
    },
    (input) =>
      answerLater(async () => {
        const { results } = await api.importPlanFolder(input);
        return results.map((result) => ({
          folder: result.folder,
          updated: result.updated,
          flownLegs: result.flownLegs,
          tour: brief(result.tour),
          warnings: result.warnings,
        }));
      }),
  );

  server.registerTool(
    ToolName.checkTour,
    {
      title: 'Check tour',
      description:
        'What to fix or look at before a tour is shared: unknown airports, legs too long ' +
        'for the aircraft, legs without alternates, VFR legs after dark, leg rules the plan ' +
        'cannot meet, tour dates, a missing author or briefing language. Problems first, ' +
        'then notes; an empty list means nothing was found.',
      inputSchema: TourIdInput,
      annotations: reading,
    },
    (input) => answerLater(async () => api.checkTour(input)),
  );

  server.registerTool(
    ToolName.previewGrandTour,
    {
      title: 'Preview a grand tour',
      description:
        'A "visit every airport" tour of a country or its regions (ISO 3166-2, e.g. UA-46) for ' +
        'an aircraft class: how many airports match, how many are visited already, the ' +
        'stages, legs, connecting stops, distance and flying time, and the regions with ' +
        'their airport counts. Nothing is saved; create_grand_tour saves it.' +
        ' Example, every airport of the Lviv region in a STOL aircraft from Lviv: {"regions":["UA-46"],"aircraftClass":"stol","start":"UKLL","stageLegs":5}.',
      inputSchema: GrandTourRequestInput,
      annotations: reading,
    },
    (input) =>
      answerLater(async () => {
        const preview = await api.previewGrandTour(input);
        return {
          ...preview,
          stages: preview.stages.map((stage) => stage.stops.map((s) => s.ident)),
        };
      }),
  );

  server.registerTool(
    ToolName.createGrandTour,
    {
      title: 'Create a grand tour',
      description:
        'Plans the grand tour (nearest neighbour and 2-opt order, connecting stops where ' +
        'targets are farther apart than a leg) and saves every stage as a tour of the library, ' +
        'tagged with the grand tour name. Returns the grand tour with its progress.',
      inputSchema: CreateGrandTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => slimGrand(await api.createGrandTour(input))),
  );

  server.registerTool(
    ToolName.listGrandTours,
    {
      title: 'List grand tours',
      description: 'Grand tours, newest first, with their countries, targets and stages.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(() => api.listGrandTours()),
  );

  server.registerTool(
    ToolName.getGrandTour,
    {
      title: 'Get grand tour',
      description:
        'Progress of a grand tour: airports visited (logbook, recorder, flown stages), in the ' +
        'stage being flown and remaining, counts per region, and each stage with its tour id ' +
        'and completed legs. An airline tour also gives airline: its routes, each flown or ' +
        'not (either direction, in the tour or outside it), and the count.',
      inputSchema: GrandTourIdInput,
      annotations: reading,
    },
    (input) => answerLater(async () => slimGrand(await api.getGrandTour(input))),
  );

  server.registerTool(
    ToolName.replanGrandTour,
    {
      title: 'Re-plan a grand tour',
      description:
        'Plans the airports not visited yet again, from `from` or where the last stage being ' +
        'flown ends: stages not started are replaced (their tours go to the trash), stages ' +
        'flown or being flown stay.',
      inputSchema: ReplanGrandTourInput,
      annotations: writing,
    },
    (input) => answerLater(async () => slimGrand(await api.replanGrandTour(input))),
  );

  server.registerTool(
    ToolName.exportGrandTour,
    {
      title: 'Export a grand tour',
      description:
        'Writes the whole grand tour as one .xtour package (each stage a tour package inside) ' +
        'to the export folder and returns its path. It is imported in the app under Grand tour.',
      inputSchema: GrandTourIdInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) =>
      answerLater(async () => {
        const folder = options.exportFolder;
        if (folder === undefined) throw new Error('No export folder is set.');
        const { name, bytes } = await api.exportGrandTourPackage(input);
        await mkdir(folder, { recursive: true });
        const file = path.join(folder, name);
        await writeFile(file, bytes);
        return { folder, files: [file] };
      }),
  );

  server.registerTool(
    ToolName.listEvents,
    {
      title: 'List events',
      description:
        'Airshows, fly-ins and festivals with their host airport (ident): the built-in ' +
        "catalog and the pilot's own. Dated events not over yet come first; the others " +
        'carry when they usually take place (recurrence) and the pilot gives the dates. ' +
        'Pass one to generate_candidates as event {name, url, startDate, endDate} with the ' +
        'ident as the destination. all: true keeps past editions too.',
      inputSchema: z.object({ all: z.boolean().default(false) }),
      annotations: reading,
    },
    (input) => answerLater(async () => api.listEvents(input.all)),
  );

  server.registerTool(
    ToolName.addEvent,
    {
      title: 'Add an own event',
      description:
        "Keeps an event in the pilot's own list: a name, the host airport, both dates or " +
        'none, the website and when it usually takes place.',
      inputSchema: AddEventInput,
      annotations: writing,
    },
    (input) => answerLater(async () => api.addEvent(input)),
  );

  server.registerTool(
    ToolName.removeEvent,
    {
      title: 'Remove an own event',
      description: "Removes one of the pilot's own events (the built-in catalog stays).",
      inputSchema: EventIdInput,
      annotations: { ...writing, destructiveHint: true },
    },
    (input) => answerLater(async () => api.removeEvent(input)),
  );

  server.registerTool(
    ToolName.searchAirlines,
    {
      title: 'Search airlines',
      description:
        'Airlines of the downloaded VRS standing-data list (CC0), by ICAO or IATA code or ' +
        'part of the name. fetchedAt null: the list was never downloaded; ask the pilot ' +
        'before calling refresh_airlines.',
      inputSchema: SearchAirlinesInput,
      annotations: reading,
    },
    (input) => answerLater(async () => api.searchAirlines(input)),
  );

  server.registerTool(
    ToolName.refreshAirlines,
    {
      title: 'Download the airline list',
      description:
        'Downloads the airline list of VRS standing-data again (goes online; a few hundred ' +
        'kilobytes), or with historic the OpenFlights files of historic airlines (routes as ' +
        'of June 2014, a few megabytes). Only when the pilot asks.',
      inputSchema: RefreshAirlinesInput,
      annotations: { ...writing, idempotentHint: true, openWorldHint: true },
    },
    (input) => answerLater(async () => api.refreshAirlines(input)),
  );

  server.registerTool(
    ToolName.importSchedules,
    {
      title: 'Read airline schedules from a file',
      description:
        "Reads the pilot's own Random Flight Database file (the program's archive, Random " +
        'Flight Database.zip, or its Database.db), or OpenSky Network flight lists the pilot ' +
        'downloaded from zenodo.org/records/7923702 (a flightlist_….csv.gz file or their ' +
        'folder; times in UTC), as airline schedules, in place of those read before: each ' +
        'airline with its flights, weekdays and departure times. The files stay on this ' +
        'computer; the pilot downloads OpenSky files themselves under its terms. Then search_airlines and airline_network with schedules, and ' +
        'plan_airline_tour with schedules flies the legs at those times.',
      inputSchema: ImportSchedulesInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) => answerLater(async () => api.importSchedules(input)),
  );

  server.registerTool(
    ToolName.airlineNetwork,
    {
      title: "An airline's routes",
      description:
        "An airline's routes for an aircraft class: each airport pair once, its distance, " +
        'whether it passes a hub, and why the class cannot fly it (gap). Downloaded from VRS ' +
        'standing-data the first time (online) and kept; refresh downloads again. hubsOnly ' +
        '(default) keeps the routes through the hubs: the data keeps old and charter routes ' +
        'with no date, so say so to the pilot and let them drop routes.',
      inputSchema: AirlineNetworkInput,
      annotations: { ...writing, idempotentHint: true, openWorldHint: true },
    },
    (input) => answerLater(async () => api.airlineNetwork(input)),
  );

  server.registerTool(
    ToolName.planAirlineTour,
    {
      title: 'Plan an airline network tour',
      description:
        'Chains the given routes of an airline (from airline_network, the ones the pilot kept) ' +
        'into one tour: every route once in either direction, each leg leaving where the last ' +
        'landed; where the chain breaks, positioning legs (marked as such), as few as possible. ' +
        'Cut into parts of partLegs legs. With save false, only the plan (nothing saved); ' +
        'otherwise saved as a grand tour of the airline, each part a tour of the library ' +
        '(get_grand_tour, replan_grand_tour work on it).' +
        ' Example: airline_network {"code":"PS","aircraftClass":"regional-turboprop"}, the pilot keeps some routes, then {"code":"PS","aircraftClass":"regional-turboprop","routes":[["UKBB","UKLL"],["UKBB","UKOO"]],"partLegs":6,"save":false}; save with save true once they agree.' +
        ' A timetable the pilot shows as a picture (a scan or a newspaper cut): read it, show the pilot the flights read, find each city\'s airport of that time with search_airports, then {"aircraftClass":"jet","routes":[["UKBB","EGLL"]],"name":"Aerosvit 1998","source":"Aerosvit timetable, summer 1998","save":false}, no code.',
      inputSchema: AirlineTourInput.extend({
        routes: AirlineTourInput.shape.routes.optional(),
        timetableId: AirlineTourInput.shape.timetableId.describe(
          'A saved timetable (list_timetables): its routes and its source, instead of routes; ' +
            'the legs it flies leave on the days and at the times printed',
        ),
        save: z.boolean().default(true).describe('Save it; false: only show the plan'),
      }),
      annotations: { ...writing, idempotentHint: false, openWorldHint: false },
    },
    ({ save, timetableId, routes, ...rest }) =>
      answerLater(async () => {
        const fromTimetable =
          timetableId === undefined ? undefined : await api.timetableTour(timetableId);
        const picked = routes ?? fromTimetable?.routes;
        if (picked === undefined || picked.length === 0) {
          throw new Error('Give the routes, or a timetableId whose lines name airports.');
        }
        const source = rest.source ?? fromTimetable?.source;
        const input = {
          ...rest,
          routes: [...picked],
          ...(source === undefined ? {} : { source }),
          ...(timetableId === undefined ? {} : { timetableId }),
        };
        return save ? slimGrand(await api.createAirlineTour(input)) : api.previewAirlineTour(input);
      }),
  );

  server.registerTool(
    ToolName.importTimetable,
    {
      title: 'Import a timetable read from a picture',
      description:
        'A timetable the pilot showed as a picture (a scan, a photo, a newspaper cut) or a ' +
        'page, as you read it: every line with the cities as printed, the airports you matched ' +
        '(search_airports; null when not sure), days and times as printed, and reading unsure ' +
        'where the print is hard to read. Answers the findings (lines to look at again with the ' +
        'pilot: no-airport, bad-days, bad-time, too-fast, too-slow, unsure), the routes and a ' +
        'source line; pass both to plan_airline_tour without code. With save false nothing is ' +
        'kept: show the pilot the lines and the findings first, then save true.' +
        ' Example (an airport board): {"title":"Lviv airport, departures","validFrom":"1964-12-01","validTo":"1965-05-14","layout":"airport-board","origin":{"city":"Львов","ident":"UKLL"},"lines":[{"to":"Киев","toIdent":"UKKK","days":"еж.","departs":"7-45","arrives":"9-15","fare":"12"}],"save":false}.' +
        ' A system timetable or a flight\'s stops down the page: "layout":"system" (or "flight"), "flights":[{"flightNumber":"33","aircraft":"Ил-18","days":"еж.","stops":[{"city":"Львов","ident":"UKLL","departs":"7-45"},{"city":"Киев","ident":"UKKK","arrives":"9-15","departs":"10-05"},{"city":"Москва","ident":null,"arrives":"12-00"}]}]; each leg becomes a line.',
      inputSchema: ImportTimetableInput.extend({
        save: z.boolean().default(false).describe('Keep it; false (default): only the check'),
      }),
      annotations: { ...writing, idempotentHint: false, openWorldHint: false },
    },
    (input) => answerLater(async () => api.importTimetable(input)),
  );

  server.registerTool(
    ToolName.listTimetables,
    {
      title: 'List timetables',
      description:
        "The pilot's timetables read from pictures, newest first, with their lines and routes counted; " +
        'then those that come with the app (builtIn: departures of Ukrainian airports a season each, ' +
        "VEKTARO's archived schedules, origin the airport), which a timetable tour can fly too.",
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(async () => api.listTimetables()),
  );

  server.registerTool(
    ToolName.listAircraftProfiles,
    {
      title: 'List aircraft profiles',
      description:
        "The pilot's aircraft performance profiles for ferry flights (fuel in lbs or gal, " +
        'speeds as true airspeed in knots), each with `missing`: what a ferry plan still needs ' +
        '(usableFuel, cruiseSpeed, cruiseFuelFlow). Never fill a missing value yourself: ask ' +
        'the pilot, then save_aircraft_profile.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(async () => api.listAircraftProfiles()),
  );

  server.registerTool(
    ToolName.listAwards,
    {
      title: 'List tour awards',
      description:
        "The pilot's tour awards, newest first: one per version of a tour flown to the end, " +
        'kept when the tour is changed or deleted. Each has the tour, dates, legs, distance and ' +
        'how the legs were shown flown (evidence: verified by a recorded track, matched in a ' +
        'logbook, or self-reported).',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(async () => api.listAwards()),
  );

  server.registerTool(
    ToolName.listBadges,
    {
      title: 'List badges',
      description:
        "The pilot's badges, from recorded flights and X-Plane's logbook: each with its " +
        'family, level reached of levels, tier (bronze to platinum), value so far, the next ' +
        'threshold and when each level was earned; badges without a level are still to earn. ' +
        'Hidden badges appear only once earned; hiddenLeft counts the rest. Badge ids are ' +
        'stable English slugs (greaser, seven-continents); describe them in your own words.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () =>
      answerLater(async () => {
        const { badges, hiddenLeft } = await api.listBadges();
        return { badges, hiddenLeft };
      }),
  );

  server.registerTool(
    ToolName.importAircraftProfile,
    {
      title: 'Import a Little Navmap performance file',
      description:
        "A new aircraft profile from one of the pilot's Little Navmap .lnmperf files (for " +
        'example %APPDATA%\\ABarthel\\little_navmap_collected.lnmperf on Windows). Values ' +
        'Little Navmap leaves at 0 stay missing.',
      inputSchema: z.object({
        file: z.string().min(1).describe('Path of the .lnmperf file'),
      }),
      annotations: writing,
    },
    ({ file }) =>
      answerLater(async () => {
        if ((await stat(file)).size > MaxLnmPerfLength)
          throw new Error(`${file} is larger than a performance file.`);
        return api.importLnmPerf({
          fileName: path.basename(file),
          text: await readFile(file, 'utf8'),
        });
      }),
  );

  server.registerTool(
    ToolName.saveAircraftProfile,
    {
      title: 'Save an aircraft profile',
      description:
        'Saves a profile typed by the pilot, or replaces one (id). Only values the pilot gave ' +
        'or that come from a source they named; null for anything not known.',
      inputSchema: SaveAircraftProfileInput,
      annotations: writing,
    },
    (input) => answerLater(async () => api.saveAircraftProfile(input)),
  );

  server.registerTool(
    ToolName.removeAircraftProfile,
    {
      title: 'Remove an aircraft profile',
      description: 'Removes an aircraft profile for good (it is not moved to a trash).',
      inputSchema: AircraftProfileIdInput,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    (input) => answerLater(async () => api.removeAircraftProfile(input)),
  );

  server.registerTool(
    ToolName.planFerry,
    {
      title: 'Plan a ferry flight',
      description:
        "A ferry flight from departure to destination for one of the pilot's aircraft profiles: " +
        'legs that each fit the usable fuel with taxi fuel, a final reserve (default 45 min at ' +
        'cruise fuel flow) and a contingency (default 10 % of the trip fuel); the fewest stops, ' +
        'then the shortest way. Stops prefer paved runways at large or medium airports or ' +
        'airports of entry; fuel at a stop is never verified, so say so. Each leg has up to 3 ' +
        "alternates within the reserve's reach (an empty list is a warning), its fuel figures " +
        "in the profile's unit and its flying day; the legs are split into days by crewDayHours. " +
        'Still air and cruise speed throughout. Warnings: no-alternate, other-stop (not a ' +
        'preferred stop), customs-missing, customs-not-covered. If the profile lacks a value the ' +
        'call fails with bad-performance: ask the pilot for it, never guess. Example: a Baron ' +
        'from Wick (EGPC) to Goose Bay (CYYR): {"departure":"EGPC","destination":"CYYR",' +
        '"profileId":"<id>","aircraftClass":"light-piston"}.',
      inputSchema: PlanFerryInput,
      annotations: reading,
    },
    (input) => answerLater(async () => api.planFerry(input)),
  );

  server.registerTool(
    ToolName.saveFerry,
    {
      title: 'Save a ferry flight as a tour',
      description:
        'Plans the ferry as plan_ferry does and saves it in the library as a one-way tour of ' +
        'type ferry: each stop says why it is there (fuel, customs, overnight), each leg keeps ' +
        'the ferry alternates, and the tour carries the Ferry Flight Briefing when the app has ' +
        'its texts. Show the pilot the plan_ferry result first and save only when they agree.',
      inputSchema: SaveFerryInput,
      annotations: { ...writing, idempotentHint: false, openWorldHint: false },
    },
    (input) => answerLater(async () => brief((await api.saveFerry(input)).tour)),
  );

  server.registerTool(
    ToolName.planFlyIn,
    {
      title: 'Plan a fly-in group',
      description:
        'One event tour from each base (2 to 10) to the same event: the request of ' +
        'generate_candidates with the event and its airport as the destination; each base ' +
        'replaces the departure. The best route from each is saved with the tag ' +
        '"fly-in: <event>"; bases that give no route are listed with the reason.' +
        ' Example: {"bases":["EDDF","LFPG"],"request":<a generate_candidates request with the event and its airport as destination>}.',
      inputSchema: PlanFlyInInput,
      annotations: writing,
    },
    (input) => answerLater(async () => api.planFlyIn(input)),
  );

  server.registerTool(
    ToolName.listSeriesPresets,
    {
      title: 'List series presets',
      description:
        'Series templates shipped with the application: pass one as preview_series input ' +
        '(with a count), changing what the pilot wants changed.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answer(() => ({ presets: SeriesPresets })),
  );

  server.registerTool(
    ToolName.previewSeries,
    {
      title: 'Preview a tour series',
      description:
        'Makes `count` tours from one template for review: an area (countries, or a base ' +
        'airport and radiusNm), a shape (point-to-point, radial-loop, hub-and-spoke) with ' +
        'its stops, optionally a stop surface (paved, unpaved), installed scenery only, and ' +
        'departures taken in turn. With distinctStops no airport is a stop twice. Nothing is ' +
        'saved; send the returned template and the indexes to keep to create_series.' +
        ' Example, ten gravel-strip loops around Anchorage: {"name":"Alaska gravel strips","aircraftClass":"stol","topology":"radial-loop","stops":3,"base":"PAMR","radiusNm":150,"stopSurface":"unpaved","count":10}.',
      inputSchema: PreviewSeriesInput,
      annotations: reading,
    },
    (input) => answerLater(async () => slimSeries(await api.previewSeries(input))),
  );

  server.registerTool(
    ToolName.createSeries,
    {
      title: 'Create a tour series',
      description:
        'Saves the chosen tours of a preview (same template and count) as tours of the ' +
        'library, named and tagged after the series, and keeps the series with its template.',
      inputSchema: CreateSeriesInput,
      annotations: writing,
    },
    (input) => answerLater(() => api.createSeries(input)),
  );

  server.registerTool(
    ToolName.listSeries,
    {
      title: 'List tour series',
      description: 'Tour series, newest first, with their area and number of tours.',
      inputSchema: z.object({}),
      annotations: reading,
    },
    () => answerLater(() => api.listSeries()),
  );

  server.registerTool(
    ToolName.getSeries,
    {
      title: 'Get tour series',
      description: 'A series with its template and its tours: route, distance and progress.',
      inputSchema: SeriesIdInput,
      annotations: reading,
    },
    (input) => answerLater(() => api.getSeries(input)),
  );

  server.registerTool(
    ToolName.moreSeries,
    {
      title: 'Preview more tours of a series',
      description:
        'The next `count` tours of a saved series, for review; add_to_series saves the chosen ' +
        'ones (same count).',
      inputSchema: MoreSeriesInput,
      annotations: reading,
    },
    (input) => answerLater(async () => slimSeries(await api.moreSeries(input))),
  );

  server.registerTool(
    ToolName.addToSeries,
    {
      title: 'Add tours to a series',
      description: 'Saves the chosen tours of more_series into the series.',
      inputSchema: AddToSeriesInput,
      annotations: writing,
    },
    (input) => answerLater(() => api.addToSeries(input)),
  );

  server.registerTool(
    ToolName.applySeriesRules,
    {
      title: 'Apply rules to a series',
      description:
        'Gives every tour of the series the tour rules of one of its tours (tourId), and keeps ' +
        'them for the tours added later. With leg, the rules of that leg go to every leg of every ' +
        'tour (each leg keeps its own route string), and to the tours added later too.',
      inputSchema: ApplySeriesRulesInput,
      annotations: writing,
    },
    (input) => answerLater(() => api.applySeriesRules(input)),
  );

  server.registerTool(
    ToolName.exportSeries,
    {
      title: 'Export a series for a catalog',
      description:
        'Writes one zip with every tour of the series as tours/<name>.xtour, as a catalog ' +
        'holds them, and SERIES.md, the pull request description with each tour’s problems. ' +
        'Tours made by a series are "not reviewed" until updated with reviewed: true.',
      inputSchema: SeriesIdInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) =>
      answerLater(async () => {
        const folder = options.exportFolder;
        if (folder === undefined) throw new Error('No export folder is set.');
        const { name, bytes } = await api.exportSeriesPackage(input);
        await mkdir(folder, { recursive: true });
        const file = path.join(folder, name);
        await writeFile(file, bytes);
        return { folder, files: [file] };
      }),
  );

  server.registerTool(
    ToolName.planIfrRoutes,
    {
      title: 'Plan IFR routes',
      description:
        "IFR routes for a tour's legs (all, or the 0-based legs given) from X-Plane's own " +
        'navdata (Custom Data before default data): runway, SID, airways, STAR, approach and ' +
        'cruise level per leg; FMS and Little Navmap exports then carry them. Returns each ' +
        "leg's route field and procedures.",
      inputSchema: PlanIfrRoutesInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) =>
      answerLater(async () => {
        const { tour } = await api.planIfrRoutes(input);
        return { ...brief(tour), legs: ifrLegs(tour) };
      }),
  );

  server.registerTool(
    ToolName.clearIfrRoutes,
    {
      title: 'Clear IFR routes',
      description: "Removes the IFR routes of a tour's legs: they are planned direct again.",
      inputSchema: TourIdInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) => answerLater(async () => brief((await api.clearIfrRoutes(input)).tour)),
  );

  server.registerTool(
    ToolName.ivaoFlightPlan,
    {
      title: 'IVAO flight plan of a leg',
      description:
        'A tour leg (0-based) as a flight plan for the IVAO network: the fields the tour knows ' +
        '(rules, aircraft type from the Little Navmap profile, airports, off-block time, ' +
        'speed, level, route, time en route, two alternates (the nearest suitable ones when the ' +
        "leg has none of its own), remarks; a VFR leg's waypoints named by their nearest " +
        'settlements; a planned departure that is past, or less than 30 minutes ahead, becomes ' +
        'one in about 30 minutes, as IVAO takes only future ones) and a link that opens ' +
        "IVAO's flight plan form filled in. The pilot signs in there, adds equipment, " +
        'endurance and persons on board, and files it; nothing is filed here.',
      inputSchema: LegInput,
      annotations: reading,
    },
    (input) => answerLater(async () => api.ivaoFlightPlan(input)),
  );

  server.registerTool(
    ToolName.nameWaypoints,
    {
      title: "Name a tour's waypoints",
      description:
        'Names the waypoints that are only "POI" or "WP3" (tours made from the plans of other ' +
        'planners): by the bay, cape, lake, mountain, castle or village within 1 NM ' +
        '(Wikidata), else by a number of their own through the tour (POI1, POI2…). Changes ' +
        'idents and names only: places, times and flown legs stay. Takes up to a minute or ' +
        'two for a long tour. unanswered: points Wikidata gave no answer for; call again to ' +
        'try them. Export the plans again afterwards.',
      inputSchema: TourIdInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) =>
      answerLater(async () => {
        const { tour, ...counts } = await api.nameWaypoints(input);
        return {
          ...counts,
          legs: tour.legs.map(({ from, to, waypoints }) => ({
            from,
            to,
            waypoints: waypoints.map(({ ident, name }) => ({ ident, name })),
          })),
        };
      }),
  );

  server.registerTool(
    ToolName.exportTour,
    {
      title: 'Export tour',
      description:
        "Writes the tour's X-Plane FMS plans or Little Navmap plans (one per leg), or its " +
        '.xtour package, and ' +
        'returns the file paths in the order flown. FMS plans are named by their airports ' +
        '(UKKK-LBBG.fms; -2 when another plan has that name). Little Navmap plans clear the ground along the leg by ' +
        '1,000 ft; one made without it says so in its comment. notInXPlane: airports whose ' +
        'scenery must be installed before X-Plane can load the plans.',
      inputSchema: ExportTourInput,
      annotations: { ...writing, idempotentHint: true },
    },
    (input) =>
      answerLater(async () => {
        if (input.format === ExportFormat.fms) return api.exportFms({ id: input.id });
        if (input.format === ExportFormat.lnmpln) return api.exportLnmpln({ id: input.id });
        const folder = options.exportFolder;
        if (folder === undefined) throw new Error('No export folder is set.');
        const { name, bytes } = await api.exportPackage({ id: input.id });
        await mkdir(folder, { recursive: true });
        const file = path.join(folder, name);
        await writeFile(file, bytes);
        return { folder, files: [file] };
      }),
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

async function answerLater(work: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return json(await work());
  } catch (error) {
    return failure(error);
  }
}

/** What a write tool returns: enough to name the tour and see its route. */
/** Each leg's IFR route, without the points' coordinates. */
function ifrLegs(tour: Tour) {
  return tour.legs.map((leg) => ({
    from: leg.from,
    to: leg.to,
    ...(leg.ifr === undefined
      ? { ifr: null }
      : {
          route: leg.ifr.routeString,
          cruiseFeet: leg.ifr.cruiseFeet,
          departureRunway: leg.ifr.departureRunway,
          arrivalRunway: leg.ifr.arrivalRunway,
          approach: leg.ifr.approach?.label ?? null,
          distanceNm: leg.ifr.distanceNm,
          cycle: leg.ifr.cycle,
        }),
  }));
}

export function brief(tour: Tour) {
  return {
    id: tour.id,
    version: tour.version,
    name: tour.name,
    route: tour.stops.map((stop) => stop.ident),
    totalNm: tour.totals.totalNm,
    days: tour.totals.days,
    warnings: tour.warnings,
  };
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

/** Airports of one scenery folder in one answer; a big folder has over a thousand. */
export const SceneryFolderPage = 200;

/**
 * Scenery folders short enough for a model: pack names, not whole paths,
 * only the airports still to install, a page at a time.
 */
export function slimSceneryFolders(
  { folders }: SceneryFoldersResult,
  { countries = [], offset = 0 }: SceneryFoldersInput = {},
) {
  return {
    folders: folders.map((folder) => {
      const here = folder.airports.filter(
        ({ isoCountry }) =>
          countries.length === 0 || (isoCountry !== null && countries.includes(isoCountry)),
      );
      const toInstall = here.filter((airport) => !airport.installed);
      const page = toInstall.slice(offset, offset + SceneryFolderPage);
      const next = offset + page.length;
      return {
        path: folder.path,
        scannedAt: folder.scannedAt,
        toInstall: toInstall.length,
        alreadyInstalled: here.length - toInstall.length,
        ...(next < toInstall.length ? { nextOffset: next } : {}),
        airports: page.map((airport) => ({
          ident: airport.ident,
          name: airport.name,
          isoCountry: airport.isoCountry,
          longestRunwayMeters:
            airport.longestRunwayMeters === null ? null : Math.round(airport.longestRunwayMeters),
          ...(airport.inXPlane ? {} : { notInXPlane: true }),
          packs: [...new Set(airport.packs.map((pack) => pack.packName))],
        })),
        problems: folder.problems.map(({ file, problem }) => ({
          file: path.relative(folder.path, file),
          problem,
        })),
        withoutAirports: folder.withoutAirports.length,
      };
    }),
  };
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

/** A hybrid with slim airports, as candidates are sent. */
export function slimHybrid(result: HybridResult) {
  return {
    ...result,
    candidate: { ...result.candidate, airports: result.candidate.airports.map(slimAirport) },
  };
}

/** A series preview with each tour as its route, distance and score. */
export function slimSeries(preview: SeriesPreview) {
  return {
    ...preview,
    entries: preview.entries.map((entry) => ({
      index: entry.index,
      route: entry.candidate?.airports.map((airport) => airport.ident) ?? [],
      totalNm: entry.candidate?.totalNm ?? null,
      flightMinutes: entry.candidate?.flightMinutes ?? null,
      score: entry.candidate?.score.total ?? null,
      warnings: entry.candidate?.warnings.length ?? 0,
      problem: entry.problem,
    })),
  };
}

/** A grand tour without the targets' places: idents, regions and status are enough. */
export function slimGrand(view: GrandTourView) {
  return {
    ...view,
    targets: view.targets.map(({ ident, region, status }) => ({ ident, region, status })),
  };
}
