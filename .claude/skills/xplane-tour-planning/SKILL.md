---
name: xplane-tour-planning
description: Plan X-Plane 12 tours with the X-Plane Tour Generator MCP server (xplane-tour-generator) - clarify region, aircraft, days and VFR or IFR, generate and compare route candidates, check them against the forecast, join pieces into a hybrid, save, edit and export tours, plan ferry flights for the pilot's aircraft, and make a tour ready to share. Use when the user asks for a flying tour, a route or a series of legs in X-Plane, a grand tour of a country, a tour series, a ferry or delivery flight, their flying statistics, or help authoring a tour for the catalog.
---

# Planning X-Plane tours

The `xplane-tour-generator` MCP server works on the airport database and tour
library of the X-Plane Tour Generator application. Every airport, runway,
frequency, alternate, time and warning comes from its tools. Never add one of
your own.

## 1. Clarify before generating

Ask only what is missing, in one short message:

- **Region:** a departure airport, a destination for a trip from A to B, or
  countries.
- **Aircraft class:** `ultralight`, `stol`, `light-piston`, `turboprop`,
  `regional-turboprop`, `jet`, `seaplane` or `helicopter`. A seaplane uses water
  runways only; a helicopter uses helipads and any runway.
- **Shape:** `point-to-point`, `radial-loop` (back to the base) or
  `hub-and-spoke`. Ask for the number of stops or spokes.
- **Rules and timing:** VFR or IFR follows from the class (IFR for regional
  turboprops and jets). Ask for the date and time when daylight matters.
  Ask how many days the user has.
- **Preferences:** whether to avoid airports already visited (`get_logbook_stats`,
  then pass `visited` as `avoided`), stay in one country, or prefer installed
  scenery (`scoreWeights` with a higher `scenery`). `get_pilot_statistics`
  answers "how much have I flown" and shows the countries and regions already
  flown, to suggest new ones.

Scenery the pilot has downloaded but not installed: `list_scenery_folders`
shows its airports still to install and their packs (`nextOffset`: there are
more). Routes prefer them by default; `folderScenery`
is `prefer`, `only` or `ignore`. The folders are chosen in the app
(Settings → Files), not here. When a result has `sceneryToInstall`, name each
airport and its pack, say it must be installed before the flight, and never
call it installed. With `inXPlane: false` X-Plane cannot load a plan to the
airport until then (`notInXPlane` of an export).

`get_presets` gives ready requests (Alaska in winter, Alaska on floats,
Ukrainian An-2 airfields, around Frankfurt). They are a good start when the
user wants an example.

For a ready VFR tour of a country, look in the library first: the app ships
the World VFR tours: at least one VFR tour for every country X-Plane has an
airfield in, and themed tours along a route or of a subject (Route 66, the
Danube, castles of the Loire, the Western Front, the music of Bach or
Chopin, the Carpathians, the Cape Epic trails; up to 60 legs), all tagged
`world-vfr` and `country-<iso code>` (`list_tours` with `tag`). When you
write such a tour, every sight a leg passes goes into its points on the
way, as many as there are (the app takes up to 60 a leg).

## 2. Generate and compare

- **Generate.** Call `generate_candidates` (or `surprise_me` when the user wants
  to be surprised, or `hundred_dollar_hamburger` for a lunch trip out to a
  nearby field and back). Keep the returned `request`: the same request with its seed
  and `plannedAt` gives the same routes, and saving needs it unchanged.
- **Compare the candidates in a short table:** route idents, legs, total NM,
  flying time, days, score, and the warnings that matter. The score has parts
  (leg fit, variety, scenery, small airfields, alternates, spread, daylight),
  so say which part makes the difference.
- **Report every leg's alternates.** Say so when a leg has none.
- **Read the warnings.** Report each one: dark VFR legs, hubs, legs too long or
  too short.
- **Weather.** When the first legs are within about 30 hours, offer
  `check_weather` with the candidate's legs and times (or `tourId` once saved).
  Report each leg end that is `below`, `temporary-below` or `marginal`, and the
  ones with no forecast. It is a forecast check, not a weather briefing: say
  so, and never re-rank or drop a candidate without telling the user why.
- **Closed airspace.** Routes in closed airspace (for example Ukraine) are for
  the simulator only. Say so every time.
- **Customs.** Pass `clearCustoms: true` unless the user does not want it: a leg
  into another country (unless both are in Schengen) then leaves from and lands at
  an airport of entry, added as a stop where needed. Say which stops are there for
  customs, and report `customs-missing` and `customs-not-covered` warnings.
  `list_customs_countries` names the countries with a list and its sources.
- **Hybrid.** When the user likes parts of several candidates, call
  `compose_hybrid`. Each piece is a candidate rank and the indexes of its first
  and last airport, where 0 is the departure. Pieces may also come from
  another run of the same aircraft class: pass its request in `otherRequests`
  and give the piece `run` 1, 2, …; the hybrid is scored with the settings of
  `request`. Show the hybrid's score beside the candidates it came from, and
  the notes on joins and repeated stops.

## 3. Save, edit, export

- **Save:**
  - `save_tour` saves a candidate (by rank);
  - `save_hybrid_tour` saves a hybrid. Both always create a new tour.
- **Edit:** `edit_tour` adds, removes, moves or replaces stops; `update_tour`
  changes the name, date, rules, briefings and scenery. A flown leg keeps
  its result when an edit only moves it; when `edit_tour` reports
  `droppedResults` above 0, tell the pilot which flown legs lost theirs.
- **Waypoint names:** when a tour's waypoints are only "POI" or "WP3" (imported
  plans), call `name_waypoints`: a place within 1 NM gives the name (Wikidata),
  the rest are numbered POI1, POI2…. Flown legs stay. When `unanswered` is above
  0, call it again; then export the plans again.
- **Review:** `get_route_warnings` and `check_tour` show what to look at.
- **Export:** `export_tour` writes FMS plans (`fms`), Little Navmap plans
  (`lnmpln`) or a `.xtour` package (`xtour`). FMS plans are named by their
  airports (UKKK-LBBG.fms, or -2 when another plan has the name), without the
  leg number: list `files` in the order flown. Little Navmap plans cruise at
  least 1,000 ft above the ground along the leg's waypoints; a plan whose
  comment says "not checked against the terrain" does not: tell the pilot, or
  export again a minute later.
- **Grand tours and series:**
  - grand tours: `preview_grand_tour`, then `create_grand_tour`; `export_grand_tour`
    writes the whole grand tour as one `.xtour`; parts every
    `stageLegs` legs, or `stageBy` `hours` (with `stageHours`) or `region`;
  - series: `preview_series` (`list_series_presets` gives ready templates), then
    `create_series` with the indexes to keep; `apply_series_rules` with `leg` shares
    one leg's rules with every leg.

## 4. Ferry flights

- **Aircraft data first.** `list_aircraft_profiles`; each profile's `missing`
  names what a ferry plan still needs. Get it from the pilot: a Little Navmap
  `.lnmperf` file (`import_aircraft_profile`) or values they type
  (`save_aircraft_profile`). Never fill a value yourself.
- **Plan.** `plan_ferry` with departure, destination, the profile and the
  aircraft class (for runways); `reserveMinutes`, `reservePercent` and
  `crewDayHours` only when the pilot names them.
- **Report** each leg (distance, time, fuel needed and left, its day and its
  alternates), each stop and why it is made, every warning, and the whole
  `briefing`: every assumption and every missing value. Say every time that
  fuel at a stop is not verified, and that the plan assumes still air.
- **Save** with `save_ferry` only when the pilot agrees: it makes a one-way
  tour of type ferry with the briefing.

## 5. A cycling race

- **Find it** with `list_cycling_editions`: the grand tours, and the stage
  races and one-day races of the UCI World Tour 2026. A race that is not
  listed is not made up from memory; say it is not there.
- **Preview** with `preview_cycling_tour`. For a one-day race (`format`
  `one-day`) ask whether the pilot wants one flight over the course or
  landings along it (`landings` true); say when landings leave one leg.
- **Report** the stages left out (`skipped`) and the climbs too high for the
  class, and that a one-day race's course is approximate.
- **Save** with `create_cycling_tour`, or `create_cycling_weeks` for a grand
  tour in weekly parts.

## 6. A timetable from a picture

When the pilot shows a timetable as a picture (a scan, a photo, a newspaper
cut) and wants to fly it:

- **Read it yourself** and show the pilot what you read as a table: flight
  number, from, to, days and times where the picture has them. Mark every
  line you could not read for sure, and ask about them; never guess a city.
- **Airports of that time.** An old timetable names cities or IATA codes.
  Find each airport with `search_airports`, and ask the pilot where a city
  had more than one airport or the airport has since moved or closed (Kyiv:
  Zhuliany or Boryspil). An airport missing from the database is reported,
  not replaced.
- **Check** with `import_timetable` (`save` false): every line as printed, the
  airports matched. Go through its `findings` with the pilot (no airport, days
  or times that make no sense, a speed no airliner flies, unsure lines), fix
  the lines, then `save` true. Ask whether the times are local or Moscow time
  when the timetable does not say. A multi-stop flight ("Lviv – Kyiv –
  Moscow", one flight number) goes in `flights` with its stops in order;
  write the aircraft type as printed ("Ил-18") on the line or the flight.
- **No timetable at hand?** Point the pilot to timetableimages.com (scans,
  Aeroflot 1955–1964 complete) or avitta.site (tables, 1970 on): they open
  a page and show it to you. Do not fetch those sites yourself; neither
  allows reuse of its data.
- **Plan** with `plan_airline_tour` without `code`: `timetableId` of the saved
  timetable (or the `routes` and the `source` that `import_timetable` gave): the routes, a `name`, and
  `source` saying which timetable it is ("Aerosvit timetable, summer 1998");
  `save` false first, then true once the pilot agrees. With `timetableId` the
  saved tour flies the printed days and times (from `plannedAt` on; local
  times by the airport's longitude, Moscow time UTC+3); the preview and a tour
  from `routes` alone keep the usual schedule. Say which.
- **Their own pictures only.** Read what the pilot shows you; never download
  timetable scans from archives for them.

## 7. Authoring a tour to share

Call `authoring_guide` and follow it:

- **Facts in briefings:** write airport facts as references
  (`{{UKLL runways}}`, `{{UKLL frequencies}}`, `{{UKLL elevation}}`), never as
  numbers.
- **Author name and scenery:** ask the user. Never invent an author name, a
  scenery link or an event.
- **Check before export:** run `check_tour` until it shows no problems, then
  export as `xtour`.

## Never

- Never invent airports, runways, frequencies, procedures, NOTAMs, events,
  scenery or prices.
- Never drop or soften a warning or the simulation-only notice.
- Never change a saved tour the user did not point to, and never delete
  anything. Deleting stays in the application.
