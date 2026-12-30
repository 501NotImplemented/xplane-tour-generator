# Changelog

What changed for the user in each release. A fix or feature branch adds
its lines under the version of the release branch it is merged into; the
section becomes the notes of the GitHub release.

## 0.9.10

- Tours to scenery you have downloaded but not installed. Choose its
  folder in Settings → Files → **Downloaded scenery**: the app reads which
  airports are in the packs (folders, ZIP, RAR, 7z) and changes nothing
  there. Tours prefer those airports, or stop only at them, or ignore
  them, as you choose under **Downloaded scenery** in the planner. A route
  lists **Scenery to install before the flight** with the pack of each
  airport; the map, the airport's card and the search show such airports
  too. X-Plane may not have the airport at all without its pack: the
  export of flight plans and **Fly this leg** say so. Packs that could not
  be read are listed with the reason. For assistants: the MCP tool
  `list_scenery_folders` and `folderScenery` in the planning tools.
- Tours → Catalog → Cycling races has the whole UCI World Tour of 2026,
  not only the three grand tours: 12 stage races (Paris–Nice,
  Tirreno–Adriatico, Itzulia, Romandie, Suisse, Pologne and more), the
  Tour de France 2026, and 23 one-day races, among them Paris–Roubaix,
  the Ronde van Vlaanderen, Milano–Sanremo, Liège–Bastogne–Liège and
  Il Lombardia, with Milano–Torino and Paris–Tours beside them.
- A one-day race is one flight over its climbs, cobbled and gravel
  sectors and towns, or, with **Land along the way**, a tour of short legs
  between the fields along the course. The courses are approximate.
- The Giro d'Italia 2027 has its rest days (17 and 24 May), so it can be
  saved as three weekly parts like the other grand tours.
- A cycling stage's length in the preview counts the way over its climbs,
  not the straight line between its airports.
- The ground along a leg follows the leg's waypoints, not the straight
  line between its airports, and the suggested VFR altitude, the booklet
  and the Little Navmap plans clear it by at least 1,000 ft. Cold Bay to
  Nelson Lagoon past Pavlof Volcano said 3,500 ft over 4,140 ft of ground;
  now 5,500 ft. An altitude whose ground is not known yet has a \*.
- FMS plans name an airport without an ICAO ident by the code X-Plane's
  FMS knows: its ICAO code, also where a scenery pack has it only as the
  FAA code (Akutan in Alaska by Air: PAUT, not XPA000B), else its FAA code
  (Chignik Lake: A79, not AK79). An airport X-Plane's navdata has by
  another ICAO code than its ident goes by that code (Khartoum: HSSK, not
  HSSS).
- FMS plans are named by their airports alone, UKKK-LBBG.fms, without the
  tour's name and the leg number. A different plan of that name in
  X-Plane's folder stays: the new one is called UKKK-LBBG-2.fms. Plans
  exported before keep their old names; delete them if you do not need
  them. The plans inside a `.xtour` package keep the long names.
- Little Navmap plans no longer go into a second folder of the same name
  inside the tour's own once Little Navmap has opened a plan from it.
- Waypoints have names that tell them apart. A tour imported from plans
  that call every sight "POI" numbers them through the whole tour (POI1,
  POI2…), and an exported plan calls a point by its name (Old-Castle), not
  WP1. For assistants: the MCP tool `name_waypoints` names such points of a
  saved tour by the bay, lake, mountain, castle or village within 1 NM
  (Wikidata), and numbers the rest.
- The Fly page no longer offers **Fly this leg** for the leg you are
  already flying.
- Links to other sites (the **IVAO flight plan**, SimBrief, charts,
  Wikipedia) open in your default browser, where you are signed in, not in
  a clean window of the app's own browser profile.
- The IVAO flight plan of a leg whose planned time is past departs in
  about 30 minutes from now, with that date in the remarks: IVAO refused
  it ("Departure Time or DOF in remarks must be in the future").

## 0.9.9

- 51 more themed World VFR tours, 289 in all. History: the Hetmanate, the
  old capitals of Rus, the Piast route, the Roman Limes, the Western
  Front, the Berlin Airlift, the Dolomites front, the Saxon churches of
  Transylvania. Aviation: the wings of Ukraine and of Poland. Music: Bach,
  a grand tour from Bonn to Budapest, Chopin, Czech and Italian composers,
  Ukrainian music. Nature: the Carpathians, the Dniester, Polissia,
  Bessarabia, the Sudetes, the Black Forest, the Eifel, Corsica,
  Sardinia, the Canaries, Wessex, the Cape Epic trails and more. Around
  the world: the Channel of Blériot and Dunkirk, Newfoundland and the
  first Atlantic flights, the Azores clippers, Market Garden, Lincolnshire's
  bomber county, the Viking road, Lapland of three countries, Sibelius,
  the US space road, the Civil War, the Colorado Plateau, the Klondike,
  Okinawa, the Kimberley, Ladakh. Every sight a leg of these tours passes
  is one of its points on the way.
- A World VFR tour's legs now suit its aircraft class: a helicopter tour
  (new) hops 5–80 NM and may use helipads, a STOL tour 15–130 NM and
  strips from 150 m, a
  turboprop tour up to 200 NM. Light piston tours keep 30–130 NM.
- The ground along a leg now tells a planned altitude **below** the
  highest ground from one only close above it, and names the lowest
  altitude that clears it by 1,000 ft. A leg planned at 6,500 ft over
  8,600 ft of Alps said only "less than 1,000 ft above".
- **Fly this leg** no longer ends a flight under way without asking:
  while the aircraft taxies, flies or rolls out after landing, the dialog
  says so and starts the leg only when you tick that the flight should
  end (it is then recorded as broken off).
- X-Plane refused the flight plan of a leg to or from an airport whose
  X-Plane ident is not an ICAO code ("invalid destination airport:
  XPA000B" for Akutan, Alaska). The FMS plans now name such an airport
  by its ICAO code (PAUT), as X-Plane's FMS knows it, in the plan loaded
  into X-Plane, the exported FMS files and tour packages.
- A leg saved as a situation in X-Plane, closed and continued later now
  counts. The app recorded two halves, one without a landing and one
  without a departure, and failed both; now it joins them when the
  situation is loaded again, and checks the leg as one flight. What you
  flew after saving is dropped, the time in between is not flight time,
  and the result says the flight was continued. The tour must still be
  the one being flown, with the same aircraft; a crash is not undone.
- A recorded flight is no longer lost when its tour cannot be written at
  that moment (a sync tool or antivirus holding the file, the tour moved
  to the trash): the flight is stored first, and the tour takes the leg's
  result at the next flight or the next start.
- Changes to one tour from different places no longer undo each other.
  A leg flown while the IFR routes were planned, a rename made while the
  tour's photo was looked up, or an edit made through the MCP server while
  the app wrote the tour: each change is now made on the tour as it is at
  that moment, and both are kept.
- Adding, removing or moving a stop no longer throws away the results of
  legs already flown: a leg that is still the same two stops keeps its
  result, even when it moves to another place in the route. Only a leg
  the edit removes, splits or joins loses its result, and the app says
  how many did.
- In a route that flies the same two airports more than once, an edit
  or **Fly it in reverse** no longer gives one leg the briefing, rules,
  IFR route or waypoints of the other. A reversed tour's distances and
  times now follow its waypoints, not the straight line.
- Opening a tour no longer saves it: the departure time's seconds made
  the page think it had changed, so the tour got a new version, a history
  entry and new leg times, and a tour with a water field or heliport
  showed an error every time it was opened.
- The tour's details (name, description, author, tags, departure) now
  save only what you changed. Newer texts of a World VFR tour, or an edit
  made through the MCP server, are no longer written back over with the
  old words. While the details save, the page's buttons stay usable and
  messages stay; a save that fails says **Not saved** with **Try again**
  instead of **Saving…** for ever, and an empty name says that a tour
  needs one.
- A settings file the app cannot read (cut short by a crash, or changed
  by hand) no longer loses your settings for good: it is kept as
  `settings.json.bad-<date>` before the defaults are saved, and the
  card at the top of Settings says so. The settings file is now written
  through a temporary file, so a crash while saving leaves the old one
  whole.
- While X-Plane's airports were read again (after an X-Plane update or
  **Refresh airport database**), search, the map and planning found few
  or no airports for minutes. They now keep the airports as they were
  until each scenery pack is read.
- The MCP server no longer fails to start while the app reads the
  airports, and an airport database left by a newer version of the app
  is set aside and built again instead of failing later.
- **Fly this leg** could not start a leg when the app had no start to
  suggest: the list showed the first parking spot, but nothing was
  chosen and **Start the flight** stayed off. The first parking spot (or
  the first runway, at a field without parking) is now chosen.

## 0.9.8

- The tour list opens faster in a large library: the app remembers what it
  read of each tour and reads a file again only after it changed. Until
  the list is in, a line with a spinner says it is being read, instead of
  counts of 0.
- The tray icon's helper, XTourTray.exe, now comes in the archive beside
  XTourGenerator.exe instead of inside it: the program no longer writes a
  program to disk and starts it, which ESET took for a trojan
  (Win32/Beh.A5, Win32/Beh.A6). Keep both files in the same folder; you
  still start only XTourGenerator.exe.
- While the World VFR tours are being added (the first start after an
  update, about a minute), a line above the tour list shows how many are
  in, and the list fills as they come instead of all at the end.
- The World VFR tours are told as plain briefings now: the invented pilots,
  crews and plots are gone. Each tour describes its route, the sights on
  the way and the real aviation history of the places it passes, and every
  fact was checked again (over 1,600 corrections: wrong sides of towns,
  heights, distances, dates). Tours you have not changed get the new texts
  at the next start; a tour you edited keeps your words.
- Most World VFR tours are loops now: they come back to the airfield they
  start from by another way, past other airfields and sights, with more
  legs (3,440 in all, from 2,609). 198 of the 238 are loops; the rest
  stay one way where X-Plane has no airfields for another way back (a
  chain of islands, a valley with one way out) or where the route itself
  is the theme (Route 66, the Danube, Cape to Cairo). A tour in your
  library that you have not edited or begun to fly is replaced by its
  loop at the next start; the old one goes to the trash, and a favorite
  stays a favorite.
- A route that flies the same two airfields more than once (Cyprus:
  Larnaca to Paphos and back, twice) kept each leg's own briefing and
  waypoints only for the first time: the later legs showed those of the
  first ones. Each leg now keeps its own, also after the route is
  changed, and the Cyprus World VFR tour gets the right texts at the
  next start.
- 45 themed World VFR tours are added, 238 in all: long routes such as
  Route 66, coast to coast across the United States and Canada, the
  Aéropostale line from Toulouse to Dakar, the Danube, the Silk Road and
  Cape to Cairo, and shorter ones of castles, coasts and parks (the Loire,
  Bavaria, Wales and Scotland, Podillia and Galicia, the Battle of Britain
  airfields and more). A tour may now have up to 60 legs.

## 0.9.7

- **World VFR tours** are now added to the library: in 0.9.6 they were
  skipped on every start after the first, so none appeared.
- The library filter of these tours has better names: "VFR-тури світу" in
  Ukrainian, and likewise in the other languages ("Tours VFR du monde",
  "Welt-VFR-Touren" and so on).

## 0.9.6

- IVAO flight plan: two alternates always when the database has them (an
  imported tour's legs, which keep none, get the nearest suitable ones for
  the tour's class), and a VFR leg's waypoints named by the nearest town
  or village from Wikidata ("DCT NOVYI-OLEKSYNETS DCT BRODY") instead of
  coordinates; coordinates stay where no settlement is within 10 km.
- **World VFR tours** come with the app: at least one VFR tour for every
  country X-Plane 12 has an airfield in (Russia and Belarus excepted), 193
  tours covering 240 countries and territories. Each tour is a story told
  leg by leg — a pilot or crew, real places and real aviation history — in
  10–16 legs of 30–130 NM between small airfields, with one to three
  sights on the way of every leg as points to pass, and every briefing in
  English and Ukrainian. Micro-states are flown together with their
  neighbours; island countries get oceanic tours. The tours are added to
  the library once, at the first start after the update; a deleted one does
  not come back.
- Tours → Source → **World VFR** shows only these tours (and hides them
  from Mine).

## 0.9.5

### Added

- Plan → Airline → Timetable from a picture → **Timetables of Ukrainian
  airports**: 178 timetables of departures from 20 Ukrainian airports
  (Boryspil, Lviv, Odesa, Dnipro, Zhuliany, Kharkiv and others), a season
  each, 1975–2021, from the archived airline schedules on VEKTARO. Choose
  an airport, open a season to see its flights as a departures board
  (flight, airline, destination, days, departure and arrival in UTC,
  aircraft) and **Plan a tour** that flies on its days and at its times.
  MCP `list_timetables` lists them too. Only some flights of a few
  airlines each year, not the whole schedule.
- The map offers a third base map, **Street map (OpenStreetMap, online)**:
  OpenStreetMap's standard tiles, besides the topographic and the simple
  offline maps.
- `xtg import-tours` keeps the briefings a download carries: the tour's
  introduction in each language and the briefing of each leg, found by its
  two airports (`briefings` and `legBriefings` in `meta.json`), so IVAO
  division tours come with their texts.

### Fixed

- Plan → Airlines: the country filter no longer offers callsigns
  (ACOM, AIRPAC…) for countries: OpenFlights lines with a comma written
  unquoted were read one column off. Countries are named in the UI
  language and sorted by that name; an airline the list names no country
  for takes OpenFlights' by its code, else its base's country.
- Plan → Airlines → My schedules: only the button clicked shows it is
  reading, and the reading tells its stage: which file of how many, then
  which airline of how many is saved.
- Plan → Airlines: hints (i) explain the Code column (ICAO and IATA
  codes), Country, Base, Routes and "Only routes through the hubs".
- Plan → Airlines, list: a click on a column header sorts the whole list
  by it (countries by their name in the UI language), a second click the
  other way; the country filter is a box that completes as you type; the
  VRS introduction shows only with today's airlines; reading schedules
  asks before it replaces those read before; "Only with routes" shows on
  My schedules too, where it always applied; the 2014 and WD marks
  explain themselves on hover; an airline with no ICAO or IATA code shows
  a dash instead of an inner code (Z001).
- Grand tour and series forms: each checkbox on a row of its own, on the
  fields' left edge, with the same gap to its text.
- Map: a grand tour is drawn whole: the part to fly now in a colour of its
  own, the other parts in the route colour, the parts flown in green, and
  the legend says which is which. Before, only the current part was a line
  (Great Loop of Poland showed 3 of its 22 legs).
- Plan → Airlines: the Ukrainian airports' boards are shown only in the
  airline list, no longer in a fold of their own; a board is named in the
  UI language ("Chernivtsi (UKLN) departures, winter 2021", in Ukrainian
  with the city's Ukrainian name), and times from the boards and OpenSky
  say UTC. The country filter has its own list in the theme's colours, a
  country and its count on one line, instead of Chrome's white datalist.
- Map: the airport popup takes the night theme; its text was light on
  white.
- Plan → Airlines: the airport boards and your saved timetables join the
  one list as a fourth source ("Board"), by the airline code in the flight
  number; routes from schedules and boards show their days and times; the
  "Data sources" fold tells each source's date while closed, and a first
  visit downloads both lists with one button; "Update the VRS routes" sits
  by the VRS line; base and routes of 2014 are in pale italics instead of a
  second "2014" mark; the source names match their marks, also in the
  night theme; your own routes and timetables have their own heading.
- Plan → Airlines: one list instead of three tabs. Today's airlines (VRS),
  OpenFlights' of 2014 and your own schedules (Random Flight Database,
  OpenSky) are merged by ICAO code (IATA without one, the exact name
  without either); each airline shows its sources and a "Source" filter
  narrows the list. An opened airline's routes come from all its sources,
  each route marked with them; 2014's are added only on "Add the routes of
  2014", unless the airline is gone since. Legs your schedules have leave
  at their days and times. The downloads sit together in "Data sources".
- Plan → Airlines: a search that finds nothing says so and offers to
  clear the filters; "Show 30 more" grows the list up to 600 airlines;
  another aircraft or "Only routes through the hubs" dims the routes while
  they update and keeps their ticks; texts fit the source (schedules read,
  the fleet's routes that cannot be flown); "Plan a tour" is one name for
  one action; the aircraft for your own routes and timetables stands above
  both folds; the Ukrainian airports' timetables have their own fold.
- Own timetable: replacing a draft with changes (new, a saved one, CSV)
  asks first, and a removed line can be put back. Errors are announced to
  screen readers, grid cells are labelled, and the focus follows an
  airline opened and closed.
- Ukrainian: the Airlines tab reads «Авіакомпанії», the list of today's
  airlines «Діючі авіакомпанії».
- Reading OpenSky flight lists no longer runs out of memory on many
  months: all 48 lists of 2019–2022 are read in one go (about ten minutes,
  up to some 3 GB of memory).

## 0.9.4

### Added

- Historic airlines: Lviv Airlines (1993–2011) has its routes, which the
  open data lacked: scheduled flights from Lviv and the charters whose both
  ends are known, from Ukrainian Wikipedia (CC BY-SA 4.0). Its base is
  Lviv, and the opened airline names where the routes come from.

## 0.9.3

### Added

- Plan → Airline → My schedules → **Read OpenSky flight lists**: choose a
  folder of OpenSky Network's monthly flight lists (2019–2022) you
  downloaded yourself; the app works out each airline's flights, weekdays
  and departure times (UTC) on your computer. The panel says where to
  download them and under which terms. MCP `import_schedules` takes such a
  file or folder too.

## 0.9.2

### Fixed

- Plan → Airline: **Only with routes** hid current airlines whose routes
  were not downloaded yet, SkyUp and Bees Airline among them, although
  their routes are there. The box is now offered for historic airlines
  only, whose routes are all known.

## 0.9.1

### Changed

- Plan → Airline: **Only with routes** (ticked at first) hides the airlines
  the data has no routes for, most of the list; untick it to see them all.
  The country counts follow it.
- An airline whose routes give no base (or that has none) shows its hub
  from Wikidata (CC0), marked WD; the base filter finds it by any of its
  hubs. Lists downloaded before need **Download again** once to get them.

## 0.9.0

### Added

- Plan → Airline → **My schedules**: read your own Random Flight Database
  file (the program's `Random Flight Database.zip` or its `Database.db`)
  and fly real airline schedules. Each airline comes with its flights,
  weekdays and departure times; an airline tour from them leaves every leg
  on the airline's next day and at its time. The file stays on this
  computer. MCP: `import_schedules`, and `schedules` on `search_airlines`,
  `airline_network` and `plan_airline_tour`.
- The Great Loop of Poland VFR comes with the app: two grand tours ready in
  Tours → Grand tours from the first start. The main loop flies the guide's
  27 legs round Poland from Pruszcz Gdański (about 1265 NM) in eight stages;
  the second holds its five local Grand Tours (Masuria, Bieszczady, Tatras,
  Beskids and the Coast). The coastal points, towns, lakes and peaks that are
  not airports are waypoints, and every leg is briefed from the guide's leg
  cards: courses, distance, time at 100 kt, VFR altitudes and landmarks. A
  built-in grand tour the pilot deleted does not come back.
- `xtg group-series` joins the library's tours that are parts of one series
  ("Title (2/6)", "Title Part 2", "Title Stage 6-10") into grand tours, one
  stage per part, flown in the order their ends join. `--skip` leaves out
  series by title, `--dry-run` only lists them; tours already in a grand
  tour are left out, so a second run adds only what is new.

### Changed

- A newly chosen X-Plane folder is used at once: the plugin's connection
  file is written there and its airports are read, with no restart.
- Planning says when there are no airports to plan with yet (X-Plane not
  found, airports still being read, or reading failed) and offers the step
  that helps; until then Generate, Surprise me and $100 hamburger are off.
  A dot marks the Settings tab while a needed step is left.
- **Choose the folder** in Getting ready opens the folder dialog at once.
- The top bar no longer says "Recording ready" before X-Plane can record:
  it says the plugin is missing, or that recording waits for X-Plane.
- The Files tab says whether the X-Plane folder was found by itself, chosen
  by you or not found, and shows the folder in use.
- The test tours the app adds are listed as **Examples**, apart from your
  own tours.
- **Clear customs at the border** is greyed out while **Stay in the
  departure’s country** is on: such a tour crosses no border.
- New grand tour: the main button is **Generate** (it was **Work it out**)
  and stands out; **Parts** has a hint that says what the parts are and
  how each way of splitting works.
- Airlines: every airline in the list has its country, base and number of
  routes; until you open it they come from OpenFlights (June 2014) and are
  marked 2014. The list can be filtered by country and by base.
- The Ferry tab says what a ferry flight is and what the planner does.
- Statistics: the longest flight names its airports beside their codes.
- Passport stamps look like border-control ones: a double frame, ARRIVAL
  with an aircraft, the date in red, an entry arrow with the airport and
  the country, in uneven ink; boxes and ovals, each leaning its own way.
- A leg's details are split into parts, each under its own heading:
  departure airport, on the way, destination airport and weather. An
  airport's elevation, runways, frequencies and charts stand in a table.
- The terrain line under the leg profile reads as a sentence, with units
  in the reader's language.
- Charts: EUROCONTROL EAD Basic (free account) is offered for airports in
  ECAC states.
- An airfield with no Wikipedia article of its own is described by the
  place it is named after, found within 10 km of it.

### Fixed

- After exporting plans for X-Plane or Little Navmap, or saving a booklet
  as PDF, the note that says where the files went stays until you close it
  (it went away after six seconds and was easy to miss).
- Opening an airline whose routes the open data does not have says so in
  your language; a failed download is no longer reported as "no routes".
- Wikipedia text no longer shows pronunciation (IPA, "listen") or stress
  marks.
- The grand tour booklet's map legend stays under its map instead of
  floating over the pages below it.
- Descriptions copied from flightsim.to no longer end with the page's own
  parts (other downloads, required add-ons, download and comment charts).
- Radio buttons sit level with their text, and the grand tour's two kinds
  have room between them.
- The grand tour's **Clear customs at the border** box has the same gap to
  its text as the boxes beside it.

## 0.8.3

### Fixed

- The IVAO flight plan of a VFR leg with waypoints follows the ICAO rules
  for the route field: every waypoint as coordinates, an airport too (an
  aerodrome is not a route point), with no DCT between them and none after
  the last one, as in `DCT 4726N01143E 4747N01300E`.

## 0.8.2

### Fixed

- The IVAO flight plan of a leg with waypoints routes through them
  (coordinates as 4724N01200E, an airport by its code) instead of a bare
  DCT.
- The timetable form (Plan → Airline → Timetable from a picture) and the
  grand tour's aircraft field no longer reach past the side panel.
- The country filter of the tour list opens inside the panel.

## 0.8.1

### Changed

- Cycling races are ready tours now: Tours → Catalog lists each race with
  its dates; "Plan this race" opens its stages, each with its leg and the
  positioning flown before it, rest days between them, and one checkbox to
  take or leave every stage. The Cycling race page under Plan is gone.
- The planner's longer explanations sit behind an "i" beside the label
  (shown on hover or keyboard focus) instead of under each field, and the
  checkboxes line up with their text.

### Fixed

- Fewer / Normal / More beside a leg's sights did nothing: the choice was
  refused.
- A place to fly over given by its airport code ("LOWS 3") lost the code in
  the saved tour, so the leg's rules showed only its coordinates.
- A mistake in "Fly over" no longer reads "The generator failed".

## 0.8.0

### Added

- German interface (Deutsch): every text of the app, the booklet and the
  companion, with German badge names; pick it in the language menu.
- French, Spanish, Italian, Portuguese (Brazil), Polish and Czech
  interfaces, complete like the German one.
- $100 Hamburger: out to a nearby field for lunch and back the same day, a
  few fields to pick from, each way within 100 NM. A button beside Surprise
  Me, "$100 hamburger from here" on the map, and the MCP tool
  `hundred_dollar_hamburger`.
- The planner prefers routes past well-known sights ("Past well-known
  sights", on by default): castles, lakes, mountains and the like known to
  ten or more Wikipedias, from a set shipped with the app.
- The booklet's route map shows each leg's sights and VFR reporting
  points.
- Mandatory waypoints from sights: "+ mandatory waypoint" beside a sight
  of a saved tour's leg, or in the popup of its mark on the map; the
  recorded flight must pass within 2 NM.
- "Check the airspaces" under the planner's routes: restricted, danger
  and prohibited areas each route's legs cross, by leg (needs the openAIP
  key).
- "Fly over" in the planner: places (airport codes, coordinates, or picked
  on the map) that each become a mandatory waypoint of the leg passing
  nearest, the leg as long as the way through them.
- A logbook landing at a leg's alternate counts as a diversion, when the
  tour gives diversions credit.
- A leg's airspaces include those of a country it flies over between its
  airports (Kraków → Budapest: Slovakia).
- Grand tours clear customs at the border too: an airport of entry is put
  in on each side of a border leg where a target is not one.
- Clear customs at the border: airports of entry for the UK, Ireland,
  France, Italy, Spain, Austria and the Czech Republic, each from its AIP
  (Italy from the customs decree), with the source and date.
- Where to eat at the hamburger's fields: restaurants and cafés within
  2 km from OpenStreetMap, looked up only when asked ("Look for food at the
  fields"; MCP `field_food`).
- Fewer, Normal or More sights per leg, chosen beside a leg's sights and
  kept for the booklet and the companion: a quota per 20 km of the leg
  (4 to 12 at Normal, 2 to 6 at Fewer, 6 to 24 at More), and each 20 km
  gets its best known sight first, so a quiet stretch shows something too.
- IVAO flight plan for a tour leg: a link beside the leg's actions opens
  IVAO's flight plan form filled in (rules, aircraft type, airports,
  off-block time, speed, level, route, time en route, alternates,
  remarks; a strip without an ICAO code as ZZZZ), which the pilot files
  after signing in; MCP `ivao_flight_plan`. Not affiliated with IVAO.
- A cycling race can be saved as one tour per race week (a rest day ends
  a week), planned a week apart and kept together as a grand tour; MCP
  `create_cycling_weeks`.
- A cycling stage's briefing says where to look for its start and finish
  towns: distance and direction from the leg's airports.
- Cycling race tours flag a climb higher than the aircraft class goes
  without oxygen (the pass plus 1,000 ft above 12,500 ft, 10,000 ft for
  a microlight), in the preview and in the stage's booklet text.
- Every badge has its own icon on its medal (the family still gives the
  shape, the level the colour): in the Logbook, on certificates and on
  each flight's badges.
- Share the statistics and the passport as an image: hours set large,
  six figures, the longest flight, the continents, the routes flown on a
  map and the passport's stamps; save it as PNG or copy it.

### Fixed

- A generated loop no longer crosses itself: its stops are put in the
  shorter order (2-opt) when every leg still fits the aircraft.
- A tour's default name opens with a capital letter ("Loop from Innsbruck").
- The grand tour's parts: "On the map" and "Open" stand apart.

## 0.7.0

### Added

- Sights nearby on the companion (the window in X-Plane and the tablet
  page): in flight, the current leg's sights within 15 NM, the nearest
  first, with how far, where on the clock ("2 o'clock"), minutes to
  reach one ahead, "below you" when over it, and on the tablet an arrow
  pointing where to look.
- A recorded flight's landing gets 1 to 5 stars in the logbook: from the
  sink rate at touchdown (60 fpm or softer for five; helicopters set
  down softer), at most three after a hard G, a star off per bounce.
- A QR code for the companion page in the settings: the tablet's camera
  opens the page and pairs with the current code, no typing.
- A recorded flight's track on the map is coloured by height, from teal
  low to red high, and the replay has an altitude profile in the same
  colours: the moment as a line, gaps shaded; click or drag it to move
  the replay.
- Route strip: the ground along an opened leg (and on each leg card of
  the booklet) with the planned altitude, the leg's sights as ticks, the
  highest ground named, and a warning when the planned altitude clears
  it by less than 1,000 ft. On the companion the aircraft rides on the
  strip, with "highest ground ahead". Heights from Open-Meteo
  (Copernicus DEM), kept once looked up; legs up to 400 NM.
- How to tell a sight from the air: a cue for its kind ("walls and
  towers, often on a hill or by water") and the size that helps, from
  Wikidata (a summit's elevation, a tower's height, a dam's length, a
  lake's area), in the leg's sights, the booklet and on the companion.
  Sights found earlier get their sizes when looked up again.
- Share a recorded flight as an image: in the logbook, an opened flight
  makes a 1600×900 card with the route, the day, the aircraft, distance,
  air time, highest altitude, the landing's stars, the badges it earned,
  the track in the colours of its height and the altitude profile; save
  it as PNG or copy it to paste into a chat.
- Sights have 1 to 3 stars for how well known they are (how many
  Wikipedias write about them), in the leg's sights and the booklet.

## 0.6.0

### Added

- IFR routes "By today's wind": each airport's latest METAR picks the
  runways the wind blows down, and the SID, STAR and approach follow
  them; the leg says which reports were used. Also `byWind` of the MCP
  tool `plan_ifr_routes`.
- Flights of an IFR tour are checked against the planned route: the
  airway points passed in order (within 5 NM; a missed one is named and
  marked on the flight map) and the cruise level reached and held for
  two minutes. A leg's route rule equal to the planned route is checked
  the same way instead of "not verifiable".
- Tour awards: a tour flown to the end gives an award with a badge the
  app draws (three stars: every leg recorded; two: recorded or found in
  a logbook; one: some legs marked by hand), on the tour's page and in
  Statistics. One per version of a tour, kept in `awards.json` when the
  tour is changed or deleted. MCP tool `list_awards`.
- A certificate for each tour award: a landscape page with the badge,
  the tour, its dates and how the legs were shown flown, and the pilot's
  name (typed on the page, kept in the browser only); print it, or save
  it as a PDF from the print dialog.
- Badges (Logbook → Badges): 54 badges for what you fly, after
  Untappd's: airports (grass, water, heliports, high, short, large,
  scenery installed), aircraft classes and types, countries, continents,
  the oblasts of Ukraine, lines crossed (equator, prime meridian, date
  line, polar circles), hours, miles, finished tours, days of the year,
  and 16 hidden ones. Up to six levels each (1, 5, 10, 25, 50, 100;
  bronze to platinum). Recorded flights earn them all; logbook lines the
  ones that need no track; a flight with a teleport or replay earns
  none. A note tells each new level once; the first time, how many your
  past flights already earned. Kept in `badges.json`.
- Fly a cycling race: a grand tour's stages as legs, from the airport
  nearest each start town to the one nearest its finish (installed
  scenery preferred), with the stage's climbs as points to pass and
  positioning legs between stages. Tour de France 2027, Giro d'Italia
  2026 and 2027 and Vuelta a España 2026, read on the organisers' route
  pages; towns and climbs placed from Wikidata, and climbs Wikidata has
  no place for from OpenStreetMap. Also as MCP tools.
- A recorded flight in the logbook shows the badges it earned, and the
  companion (the window in X-Plane and the tablet page) lists the new
  badges for an hour after a flight ends.
- Two more badges: Capital Gains (a landing within 25 NM of a country's
  capital, from Wikidata) and Island Hopper (small islands under
  25,000 km², from Natural Earth). Seven Continents, Homeland, Line
  Crosser and To the Moon and Back give a printable certificate, like a
  tour's. The MCP server has `list_badges`.
- Badges for landings, time and weather, and emergencies (20 more, 74
  in all): Greaser (60 fpm or softer), Hat Trick, Crosswind Cowboy (15,
  20, 25 kt), Night Owl, In the Soup, Singing in the Rain, Brass Monkey,
  Desert Heat; Engine Out, Dead Stick, Fire in the Hole, Gear Up Ego
  Down, Partial Panel, Hydraulic Hero, Lights Out, Off-Field Hero; and
  hidden Kangaroo, Crater Maker, Miracle on the Hudson, Murphy's Law.
  The recorder now keeps each touchdown's sink rate (from the
  variometer), G, crosswind, the sun, visibility, rain, temperature and
  gear, and X-Plane's own failures that began in the flight. An
  emergency counts when the failure began in the air and the flight
  ended in a stop without a crash. These need the updated plugin; an
  older plugin still works, without them.
- Helicopter ICAO types (R22, R44, Bell 407, S-76 and more) are
  helicopters now, not light pistons.
- Event catalog: arrival pages of the organisers (read 2026-12-10) for
  Classic Fighters Omaka, Abbotsford, Shuttleworth, Popham, Aviatická
  pouť, Triple Tree, Valdez, the AOPA Buckeye fly-in, SleapKosh and
  Blakesburg; the alternates the organisers name for Omaka (Woodbourne,
  Picton) and Blakesburg (Ottumwa, Oskaloosa, Albia, Centerville,
  Bloomfield) come first on the last leg. Dittinger Flugtage says it
  takes no fly-in aircraft. SleapKosh and Blakesburg get their 2027
  dates from the organisers' pages.

### Fixed

- Quitting from the tray no longer stops the application with an error
  before it has saved the flight in progress and cleaned up.
- The top bar no longer scrolls out of view when a tour's leg table is open in the side panel.
- A tour photo is looked for again later when Wikimedia is busy or offline, instead of an error.

## 0.5.0

### Added

- "For my aircraft" in the tour list goes by the profile when My aircraft
  is one: only tours whose every airport has a runway it can use, long
  enough and of a surface it takes. A tour with such an airport is
  marked, naming the airports.
- A saved tour's page checks the weather too: each leg's departure and
  arrival at the planned times against the TAFs, by the tour's rules.
- Little Navmap's logbook counts too: its X-Plane flights that X-Plane's
  own logbook lacks join the logbook, the statistics, the passport and
  the visited airports, marked "Little Navmap".
- Tour from a folder: pick or drop a folder with a tour's flight plans
  (Little Navmap, X-Plane, MSFS, GPX), one per leg, in any order. The
  legs are put in the order flown by their airports; plans that do not
  join get a positioning leg; legs your logbooks have flown already can
  be marked flown; each folder inside becomes a tour of its own. Picking
  the same folder again updates its tour and keeps the flown legs. The
  MCP server has it too (`preview_plan_folder`, `import_plan_folder`).

## 0.4.1

### Added

- A Linux build: `XTourGenerator-0.4.1-linux.tar.gz` next to the Windows
  zip, for 64-bit Linux with Chrome or Chromium. It has no tray icon: run
  it from a terminal and press Ctrl+C to quit. The file and folder picker
  is Windows-only for now; booklet printing, the logbook and Little
  Navmap's folder are not yet tested on Linux.

## 0.4.0

### Changed

- Six sections instead of eleven: Plan, Tours, Fly, Logbook, Airport
  database, Settings. Every import (a tour, a community pack, a
  timetable) is in one place; a tour opens on its own page with an
  overview and an editing tab.
- A "Getting ready" card in Settings lists what is still to set up
  (X-Plane folder, airport database, logbook) and leads to each.
- One logbook: X-Plane's own lines and the flights the application
  recorded in one list, with totals and a filter by source.
- Pending actions show a spinner on their button, and messages appear
  at the foot of the panel and go away by themselves.
- Search puts airliner airports first among equal matches: "Kyiv" gives
  Boryspil and Zhuliany before the city's helipads.
- Transparent runways (Gateway airports drawn over photos) count as
  paved: Katowice, Larnaca and others had been unusable.

### Added

- My aircraft: pick an aircraft profile or a class once; planning, the
  ferry planner and the tour list use it. A profile gets a class, guessed
  from its fuel and speed.
- Tour list filters: tours for my aircraft, and only tours in the map
  view, following the map as it moves; search finds authors, ICAO idents
  and descriptions too.
- Airlines page: a list of airlines with code, country, base and number
  of routes; an airline opens with its routes in a table and on the map.
- Airline tours flown as the airline's fleet: each route with the
  aircraft the airline would use (a jet for an airliner route, a regional
  turboprop for a short hop; for historic airlines the types they flew),
  the tour split into parts by aircraft. Planning again keeps them.
- Passport in Statistics: a stamp for every country landed in, with the
  day and airport of the first landing, and the countries of each
  continent.

0.3.0 was not published on its own: everything listed under 0.3.0 in
[CHANGELOG.md](https://github.com/501NotImplemented/xplane-tour-generator/blob/main/CHANGELOG.md#030)
is in this release too.

## 0.3.0

### Added

- Event catalog: 31 more fly-ins and airshows worldwide (Paris, Dubai,
  Abbotsford, Cosford, Shuttleworth, Sanicole, Pardubice's Aviation Fair
  at Hradec Králové, Triple Tree, Valdez, Buckeye, Omaka, the Blue Angels'
  2027 shows and more), 18 of them with their 2027 dates as read on the
  organisers' pages; each says whether it is an airshow or a fly-in.
- An event's overflow airports: nearby airports that take its overflow
  traffic, given in Fly to an event (or kept with your own events), come
  first among the last leg's alternates.
- Airlines: find a real airline and see its routes for your aircraft
  class, through its hubs or all of them, with the ones the class cannot
  fly and why, and the network on the map; untick the routes you do not
  want. Routes come from VRS standing-data (CC0), downloaded only when
  you ask and labelled with their date. API `/api/airlines`, MCP tools
  `search_airlines`, `refresh_airlines`, `airline_network`.
- Airline network tours: the routes you kept, chained so each leg leaves
  where the last one landed, every route once; where the chain breaks, a
  positioning leg, marked as such. Saved as a grand tour in parts of 8
  legs (or your number), re-planned like any grand tour. API
  `/api/airlines/tour`, MCP tool `plan_airline_tour`. A part keeps its positioning marks
  when it is edited, on every leg that still joins the same two airports.
  Jets and regional turboprops get IFR routes from X-Plane's navdata on
  every leg, when the navdata is there; VFR classes stay direct.
  Your own list can say where it comes from (`source`, such as the
  timetable you read from a scan), shown with the tour's progress.
- Timetables (first part): the days and times of a printed timetable
  understood ("еж.", "1,3,5,7", "x6", "Mo-Fr"; "15-45", "3:45 PM"), and
  the checks that point at a line read wrong: no airport, the same airport
  twice, days or times that make no sense, a speed no airliner flies.
  Kept in the data folder (the lines as read, never the picture); MCP
  tools `import_timetable` and `list_timetables`; `plan_airline_tour`
  takes a saved timetable (`timetableId`) for its routes and source.
- Timetable from a picture, in the Airlines tab: the picture (kept in the
  browser, never sent) beside a grid of the lines; Check marks the lines to
  look at again, Save keeps the timetable, and its routes are planned as a
  tour named after it. CSV in and out to share a timetable or type it in a
  spreadsheet. API `/api/timetables`.
- Timetable days and times: an airline tour made from a saved timetable
  flies it as printed. A leg a timetable line flies leaves on the next day
  that flight operates, at the printed time, and lands at the printed
  arrival; positioning legs follow on after a turnaround. Moscow time is
  taken as UTC+3; a local time by the airport's longitude, as the app has
  no time zones. MCP `plan_airline_tour` with `timetableId` does the same.
- The timetable flight on its leg: flight number, days, times and fare as
  printed ("№ 105 · еж. · 7-45 – 9-15 · 12 руб."), under the leg in the
  tour and on the companion page; kept when the tour is planned again.
- More timetable layouts: an airline's system timetable and one flight's
  stops down the page, where a multi-stop flight ("Lviv – Kyiv – Moscow",
  one flight number) becomes a line for each leg; pasted text and files.
  The aircraft type as printed is kept on each line and shown with the leg.
  A table pasted from a spreadsheet (tab-separated) reads like CSV.
- Where to find timetables, in the timetable screen: links to
  timetableimages.com (scans, complete Aeroflot timetables 1955–1964) and
  avitta.site (flights as tables, 1970 on), with how to read a page in.
  Links only: the app does not fetch or keep their pages.
- Route Replay: an opened recorded flight plays back on the map, at 1× to
  300× or by dragging along it, with altitude, ground speed, airspeed and
  heading at each moment. Where the track has no data the replay says so,
  lists the gaps, and keeps the aircraft (grey) where it was last recorded.
- Route Fidelity Score: a recorded flight that flew a tour leg gets a mark
  out of 100 against the planned leg, part by part: distance off the route
  line (as a great circle, mean and worst), waypoints passed within 2 NM,
  the cruise altitude held longest against the IFR one, and the right
  airports. Parts the leg cannot judge (speed, SID and STAR tracks) are
  left out with the reason, not counted as zero; stretches more than 5 NM
  off the route are orange on the map.
- Airline network progress: "37 of 112 routes flown", counting a route
  flown either way, in the tour or outside it (X-Plane's logbook and
  recorded flights). The map and the grand tour booklet draw the network
  with flown routes apart from the rest.
- Airline tours as out-and-backs: from the hub to each destination and
  back, swept clockwise from north.
- Historic airlines: OpenFlights' routes as of June 2014 (ODbL), for
  airlines that are gone or have changed, such as Malév or Air Berlin;
  downloaded when you ask.
- Your own routes: paste a list or a CSV (one route per line, multi-stop
  lines too) and plan it as a tour, as a chain or as out-and-backs.
- Companion: a read-only page for a tablet or phone on your home
  network with the current and next leg, the destination's runways,
  frequencies and weather, the alternates and the leg checklist. Off by
  default; turn it on in Settings and pair the tablet with the code
  shown there.
- Companion window inside X-Plane (also in VR): Plugins → X-Plane Tour
  Generator → Companion window shows the same leg, destination, weather
  and checklist without leaving the simulator. Needs the plugin of this
  version.
- Companion live rules: during the flight, the page and the window show
  each rule of the leg as passing or broken so far (altitude band, speed
  limit, departure window, time limit, tour dates, allowed aircraft);
  touchdown rate, waypoints and customs are checked after landing.
- Weather check of route candidates: each leg's departure and arrival
  against the TAFs (aviationweather.gov), VFR or IFR minima, with
  "below the minima", "a spell below (TEMPO)", "marginal VFR" or "no
  forecast yet" beyond a TAF's reach; candidates re-ranked by it, never
  removed. API `/api/taf`.
- Statistics: flights, hours, landings, distance, airports, countries
  and regions, by aircraft and by year, the longest flight and each
  airline network's progress, from X-Plane's logbook and the recorded
  flights (each flight counted once). Local only. API
  `/api/pilot/statistics`.
- Coverage map: while Statistics is open, the map shows every airport
  you have flown from or to, the routes between them, and the countries
  visited outlined.
- Aircraft performance profiles for ferry flights (new Ferry section):
  import a Little Navmap `.lnmperf` file or type usable fuel, cruise
  speed and fuel flow; nothing is filled in for you, and each profile
  says what a ferry plan still needs. API `/api/aircraft-profiles`;
  MCP tools `list_aircraft_profiles`, `import_aircraft_profile`,
  `save_aircraft_profile`, `remove_aircraft_profile`.
- Ferry flight planner: legs from departure to destination that each fit
  the profile's fuel with taxi fuel, a 45-minute final reserve and 10 %
  contingency (both changeable); fewest stops, then shortest. Stops
  prefer paved runways at controlled airports or airports of entry, each
  marked "fuel not verified"; every leg lists alternates within the
  reserve's reach and its flying day (overnight stops after 8 flying
  hours, changeable). API `POST /api/ferry/plan`, MCP tool `plan_ferry`.
- Ferry Flight Briefing and planner page: under the aircraft profiles,
  plan a ferry from one airport to another and see each leg's fuel, its
  alternates and its day, the stops and why they are made, every
  assumption (still air, reserve, taxi fuel, crew day, fuel not
  verified) and every value the profile lacks; the route is drawn on
  the map. "Save as a tour" keeps it as a one-way ferry tour with the
  briefing in each language. API `POST /api/ferry/save`, MCP tool
  `save_ferry`.
- MCP: `check_weather` checks a saved tour's legs, or any legs with
  times, against the TAFs; `get_pilot_statistics` gives the Statistics
  section's figures. The main planning tools now carry a worked example
  each, and the planning skill covers the weather check, ferry flights
  and statistics.
- Event catalog: AERO, SUN 'n FUN and AirVenture 2027 link the
  organiser's page where the year's arrival procedure is published, with
  the day it was checked; AERO's partner airfields (Mengen, Leutkirch,
  Konstanz, Neuhausen ob Eck, Biberach) come first among the last leg's
  alternates.
- Airports a tour's plan names that X-Plane does not have stay in the
  tour, where the plan puts them, with a warning to add their scenery
  before flying the leg, instead of being left out.
- Settings → Where your files are: X-Plane's logbook can be a file or a
  folder anywhere (a backup copy, another installation), read instead of
  `Output/logbooks`; and a folder of Little Navmap `.lnmperf` files,
  each one an aircraft profile read as its file changes, so they need
  not be imported one by one. API `/api/settings/paths`.
- A tour's aircraft picked from the aircraft profiles on the tour's Edit
  page, as well as taken from Little Navmap. API `updateTour`
  `aircraftPerformance: { profileId }`.
- Long tours from someone else (more than 60 legs, a flight round the
  world) appear in Grand tour too, whole as their author laid them out,
  with their source and page; they are never planned again.

### Changed

- A tour's page has two tabs: Overview (what the tour is, the legs, the
  fly button) and Edit (details, aircraft, stops, rules, design,
  publishing). The favourite is a star by the name.
- The tour list starts folded, every country under its continent; Expand
  all opens it.
- No limit of 60 stops: a tour may be as long as its route (a world tour
  of 437 legs is one tour). A package holds two plan files for every leg.
- The logbook and the statistics are one section, Logbook, with a
  Flights and a Statistics tab.
- Sections renamed: Airport database (was Airports), Ferry flight (was
  Ferry).
- Legs over the date line are drawn across the Pacific, not round the
  world.

## 0.2.0

### Added

- IFR routes from X-Plane navdata: departure runway, SID, airways, STAR
  and approach on each leg, in the FMS plans and in Little Navmap.
- Tour series, and the country grand tour: every airport of a country,
  split into tours, with the visited ones marked on the map.
- Touch-and-go and low pass points on legs, checked by the recorder.
- Surprise Me and Hub and Spoke tours.
- Little Navmap plans: export a tour, open a leg, import a plan.
- A tour from X-Plane `.fms` and GPX files as well as Little Navmap plans
  ("Import flight plans…"); the ends of a GPX track are taken as the
  nearest airports.
- The community tour catalog, and tours flown in reverse.
- "Look inside" a catalog tour before downloading it: its cover image,
  briefing, legs and rules, read from the checked package.
- Scenery a tour recommends or requires: the author lists each one's name,
  link, airport and whether it is payware; the tour, its package and the
  catalog preview show the list, and whether the reader has a custom
  scenery installed for each airport.
- The country or region a route keeps to is outlined on the map: the
  generator's countries, a grand tour's country or regions (Natural Earth,
  about 1.7 MB of outlines shipped with the application).
- Seaplane and helicopter classes: a seaplane on floats lands on water
  runways only (stops and alternates), a helicopter on helipads, heliports
  and any runway; an "Alaska on floats" test tour from Lake Hood.
- Route score weights in Settings: how much leg lengths, runway variety,
  scenery, small airfields, alternates, spread and daylight count when
  candidates are ordered; 0 turns a part off. Surprise Me uses them, the
  API and MCP take them per request, and a saved tour keeps its weights.
- Hybrid Tour Builder: join pieces of the candidates of one run (for
  example the start of one, the middle of another and the end of a third)
  into a route that is checked and scored like them, compared with the
  candidates it came from, and saved as a tour. Earlier runs of the
  session can be brought back from a list. Pieces can also come from
  earlier runs of the session for the same aircraft class; the saved tour
  keeps those runs with its pieces.
- MCP tools `compose_hybrid`, `save_hybrid_tour`, `get_presets`,
  `get_route_warnings`, `get_logbook_stats` and `authoring_guide`, and the
  `xplane-tour-planning` skill for Claude Code.
- "Check the frame rate" under the map legend: moves the map over the
  densest airports for about ten seconds and reports the frames a second
  against the target of 50.
- Airspaces on the way, sights and VFR reporting points for each leg.
- Map editing of an open tour: the popup of an airport adds it where it
  lengthens the route least, or removes it when it is a stop; the map keeps
  its view while the tour changes.
- Clear customs at the border, on by default: a leg into another country,
  unless both are in the Schengen area, leaves from and lands at an airport
  of entry. The generator puts one in as a stop and the leg card says why;
  the tour rules, the check before publishing and the recorder check it.
  Lists of airports of entry, with their sources, for Ukraine, Poland,
  Slovakia, Hungary, Romania and Moldova; elsewhere a border leg is only
  flagged. MCP tool `list_customs_countries`. Border legs take airports of
  entry as alternates first, and Surprise Me and tour series clear customs
  too.
- Grand tour parts cut by flying hours (at the class's cruise speed) or
  one per region, besides every N legs; N is then the most legs a part
  may have. Two built-in grand tours to start from: every airport in
  Ukraine (a part per oblast) and every public airport in Poland.
- A whole grand tour in one `.xtour` package, each part a tour package
  inside: Download package and Import a grand tour in the Grand tour card,
  `GET /api/grand-tours/:id/package`, `POST /api/grand-tours/import`, MCP
  tool `export_grand_tour`. A grand tour booklet to print: a map of every
  part over the targets by status, the parts as a checklist, the regions.
- A grand tour's area drawn on the map: every airport inside it, across
  borders too, or only a chosen country's airports in it (`polygon` in
  the API and MCP).
- Tour series: one leg's rules for every leg of every tour (each leg
  keeps its route string), kept for tours added later; three series
  templates to start from (grass strips of Ukraine, weekends around Lviv,
  regional routes of Poland), MCP tool `list_series_presets`.
- Event Destination tours, first part: fly to an event (name, dates,
  website) at the destination; the tour is planned to land the day
  before it opens, saved as an event tour, and the tour view says when it
  is planned after the event.
- Event calendar: "From the calendar" in Fly to an event fills the
  destination, name, website and dates from 26 airshows and fly-ins
  (AirVenture, AERO, RIAT, Farnborough, Duxford, Avalon and more; dates
  only where the organiser has published them, with the page they were
  read from), plus the pilot's own events (`events.json` in the data
  folder). API `/api/event-catalog`, MCP tools `list_events`,
  `add_event`, `remove_event`.
- The booklet of an event tour names the event on the cover with its
  days and when the last leg lands, and says when the tour lands after
  the event.
- Fly-in groups: the same event tour from 2 to 10 bases, one tour each,
  saved with the tag "fly-in: <event>" (Fly to an event → Fly-in group;
  API `/api/fly-in`, MCP tool `plan_fly_in`).
- The year's arrival procedure of an event (a NOTAM or the organiser's
  arrival page) as a link: given in Fly to an event, kept in the tour,
  shown in the tour view and on the booklet cover; never reproduced.
- Airport facts in briefings: `{{UKLL runways}}`, `{{UKLL frequencies}}`,
  `{{UKLL elevation}}` or `{{UKLL}}` for the name, filled in from each
  reader's airport database; the check before publishing names an airport
  it does not know.
- Extended tour and leg rules: altitude band, touchdown rate, speed limit
  below a level; a test flight for the tour's author.

### Changed

- The README describes what the application does for a pilot; building
  from source moved to `docs/development.md`.
- Ukrainian terms follow R. O. Hilchenko's English-Ukrainian dictionary of
  aviation terms: «аеродром», «льотна книжка», «ЗПС», «крейсерський
  ешелон» and others.
- Button labels stay centered when a button is stretched.

### Fixed

- When the application stops answering, the page says so and keeps
  checking, instead of showing "running".
- Each section keeps its own route on the map; switching sections no longer
  shows a route from another one.
- A wide leg table scrolls inside its panel instead of overflowing it.
- A grand tour's default name is "Grand tour of <country>".
- Catalog: leg and tour counts agree with the number ("1 leg", "2 tours");
  an empty catalog says "no tours".
- Series: the count beside "More tours" has a label; the runway surface
  filter reads "Runway surface at stops".
- The planner's examples are called "Ready example" instead of "Test tour".
- Grand tours show regions by name ("Lviv Oblast", from OurAirports
  regions.csv, now shipped and updated with "Update from OurAirports"),
  in columns; the unassigned region reads "Region unknown". Card buttons
  wrap with spacing, deleting kept apart.
- The aircraft type list groups VFR and IFR classes, names each class with
  typical types ("Light piston — C172, PA-28, SR22") and says under it what
  the generator does with it: leg lengths, runways, cruise speed, rules.
- Translation audit: Ukrainian units are фт, вуз and фт/хв throughout;
  typographic apostrophes; «мапа» for the app's map; leg counts in
  grand tours and series agree with the number; gender-neutral wording
  for visited airports; clearer daylight warning and sights title.
