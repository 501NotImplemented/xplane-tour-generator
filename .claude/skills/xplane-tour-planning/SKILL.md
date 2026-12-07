---
name: xplane-tour-planning
description: Plan X-Plane 12 tours with the X-Plane Tour Generator MCP server (xplane-tour-generator) - clarify region, aircraft, days and VFR or IFR, generate and compare route candidates, join pieces into a hybrid, save, edit and export tours, and make a tour ready to share. Use when the user asks for a flying tour, a route or a series of legs in X-Plane, a grand tour of a country, a tour series, or help authoring a tour for the catalog.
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
  scenery (`scoreWeights` with a higher `scenery`).

`get_presets` gives ready requests (Alaska in winter, Alaska on floats,
Ukrainian An-2 airfields, around Frankfurt). They are a good start when the
user wants an example.

## 2. Generate and compare

- **Generate.** Call `generate_candidates` (or `surprise_me` when the user wants
  to be surprised). Keep the returned `request`: the same request with its seed
  and `plannedAt` gives the same routes, and saving needs it unchanged.
- **Compare the candidates in a short table:** route idents, legs, total NM,
  flying time, days, score, and the warnings that matter. The score has parts
  (leg fit, variety, scenery, small airfields, alternates, spread, daylight),
  so say which part makes the difference.
- **Report every leg's alternates.** Say so when a leg has none.
- **Read the warnings.** Report each one: dark VFR legs, hubs, legs too long or
  too short.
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
  changes the name, date, rules, briefings and scenery.
- **Review:** `get_route_warnings` and `check_tour` show what to look at.
- **Export:** `export_tour` writes FMS plans (`fms`), Little Navmap plans
  (`lnmpln`) or a `.xtour` package (`xtour`).
- **Grand tours and series:**
  - grand tours: `preview_grand_tour`, then `create_grand_tour`; `export_grand_tour`
    writes the whole grand tour as one `.xtour`; parts every
    `stageLegs` legs, or `stageBy` `hours` (with `stageHours`) or `region`;
  - series: `preview_series` (`list_series_presets` gives ready templates), then
    `create_series` with the indexes to keep; `apply_series_rules` with `leg` shares
    one leg's rules with every leg.

## 4. Authoring a tour to share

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
