# Tours

Your library: every tour you saved or imported, your grand tours, and
tours ready to fly from the catalog. Three tabs: **Tours**, **Grand
tours** and **Catalog**.

[Help home](README.md) · [Plan](plan.md) · **Tours** · [Fly](fly.md) ·
[Logbook](logbook.md) · [Airport database](airport-database.md) ·
[Settings](settings.md)

## Tours

![Tours: the list with its filters](images/tabs/tours-tours.jpg)

- When the app starts, a line with a spinner shows while the library is
  being read; in a library of a few thousand tours that takes a few
  seconds the first time.
- **Search** by name, ICAO code, airport, author or description.
  **Favorites only**, **For my aircraft** and **Only on the map** narrow
  the list down.
- **All**, **Mine**, **Community**, **Examples** and **World VFR** say
  whose tours to show. Examples are the test tours the app adds by itself
  once the airports are read. World VFR are the 289 VFR tours that come
  with the app: at least one for every country X-Plane has an airfield
  in, and themed tours along a route or of a subject (Route 66, coast to
  coast, the Aéropostale line, the Danube, castles of the Loire or of
  Podillia, the Western Front, the Berlin Airlift, Market Garden, the
  music of Bach, Mozart and Chopin, the Azores, Okinawa, the Klondike, the
  Grand Canyon), some of them 20 to 50 legs long. Each is planned for an
  aircraft class: most for a light piston aircraft, a few for a STOL
  aircraft with short hops between bush strips or battlefields, and a few
  for a turboprop with legs up to 200 NM over sea or high mountains. Most are loops that come
  back to the airfield they start from by another way. Each has a briefing
  for every leg in English and Ukrainian: the sights below, the real
  aviation history of the places, and where to fly. A newer version of the
  app brings newer texts and routes to the tours you have not changed (a
  tour whose route changed is replaced; the old one goes to the trash); a
  tour you edited, or have begun to fly, stays as it is. They are added once, at the first start after
  an update, which takes a minute: a line above the list shows how many
  are in, and the list fills as they come. A deleted one does not come
  back.
- Filters by continent, country, route type, aircraft type, status,
  legs, days and total distance. Each filter shows how many tours it
  keeps.
- **Group by** continent and country, route scheme or aircraft type;
  **Sort by** name, distance, legs, days, last change or progress.
- **Import…** reads an `.xtour` package. **Tour from a folder…** makes a
  tour from a folder of flight plans, one per leg: the legs fall into the
  order they are flown, and legs already in your logbook are marked
  flown.
- **Continue** at the top brings back the tour you are flying.

### A tour's page

![A tour's page: overview, the route on the map](images/tabs/tours-tour-page.jpg)

Click a tour to open it. **‹ Previous** and **Next ›** walk through the
list.

- The top line says whether the tour is being flown. **Fly this tour**
  (or **Stop flying it**) makes it the tour the logbook checks flights
  against.
- **Scenery to install before the flight** lists the stops whose scenery
  you have [downloaded but not installed](plan.md#downloaded-scenery),
  with the pack of each. X-Plane cannot load the plans with airports it
  does not have until then; the export names them.
- **Export** gives FMS plans for X-Plane, plans for Little Navmap, the
  `.xtour` package to share, and the **booklet** to open or save as PDF.
  **More** holds **Copy** and **Fly it in reverse**.
  The FMS plans are named by their airports: UKKK-LBBG.fms. When X-Plane's
  folder has a different plan of that name, from another tour or your own,
  it stays, and the new one is called UKKK-LBBG-2.fms.
  Load the FMS plans exported here in X-Plane rather than exporting them
  again from Little Navmap: where a scenery pack leaves an airport's ICAO
  code empty, Little Navmap writes its FAA code (CDB for Cold Bay, PACD),
  and the aircraft's FMS refuses the plan.
  In the plans a leg's points go by their names, shortened to 12
  characters (Old-Castle); points without one are numbered. Points that
  other planners all call "POI" become POI1, POI2… when you import them.
- **Overview** has the route, the aircraft class, the legs with distance,
  course, time and altitude, warnings (an airport X-Plane does not have,
  a runway too short for your aircraft), and **Check the weather**.
  An opened leg draws the ground along it against the planned altitude
  and warns when that altitude clears the highest ground by less than
  1,000 ft, or lies below it, with the lowest altitude that clears it.
  The ground follows the leg's waypoints. The suggested VFR altitude
  clears it by at least 1,000 ft; a **\*** beside an altitude means the
  ground is not known yet, only the two airports: open the leg to look it
  up. A new tour's legs fill in by themselves, about five a minute, up to
  20 legs. The ground is sampled, so check the chart too.
- **Edit** changes stops, legs, the aircraft and the tour's rules, and
  adds a briefing, a cover photo and recommended scenery for others. The
  details save by themselves a moment after you stop typing; **Saved**
  shows by the tabs, or **Not saved** with **Try again**. A
  leg you have flown keeps its result when you add, remove or move other
  stops; only a leg the change removes, splits or joins loses it, and
  the app tells you how many did.
- Each leg has an **IVAO flight plan** link: it opens IVAO's flight plan
  form filled in with the leg (departure, destination, route through the
  leg's waypoints, altitude, two alternates). A VFR leg's waypoints are
  named by the nearest town or village (Wikidata), coordinates where none
  is within 10 km. A leg without alternates of its own (an imported tour)
  gets the nearest suitable ones for the tour's aircraft class. IVAO takes
  only a departure in the future: when the leg's planned time is past or
  less than half an hour ahead, the plan departs in about 30 minutes (UTC),
  with that date in the remarks; change both there if you leave later. The form
  opens in your default browser, so a sign-in you already have there is
  used. Sign in if it asks, add your
  equipment, endurance and persons on board, and file it yourself. The
  app is not affiliated with IVAO or VATSIM.

A first tour from start to finish, booklet included: [the walkthrough](README.md).

## Grand tours

![Tours → Grand tours: every airport in Ukraine, with its parts](images/tabs/tours-grand-tours.jpg)

Your grand tours, with **New grand tour** to plan one (it opens
[Plan → Grand tour](plan.md#grand-tour)). A grand tour's page shows:

- how many of its airports you have visited, in the current part and
  left, also **By region**;
- **Show on the map**, **Re-plan the rest** (from where you are now),
  **Booklet**, **Download package** and **Delete grand tour**;
- the parts, each with its legs flown, **On the map** and **Open**.

A landing counts even when you flew it outside the grand tour.

## Catalog

![Tours → Catalog: cycling races and the tour catalog](images/tabs/tours-catalog.jpg)

Tours made by others, ready to fly.

- **Cycling races** as flying tours, in three lists: the **grand tours**
  (Tour de France, Giro d'Italia, Vuelta a España), and the **stage
  races** and **one-day races** of the UCI World Tour 2026, with
  Milano–Torino and Paris–Tours. **Plan this race** opens one.
  - A race of several days: each stage is a leg from the airport nearest
    the start town to the one nearest the finish, with the stage's climbs
    as points to fly over where they are known (the stage races list
    none). Pick the stages, the aircraft class, and save it as one tour
    or, for a grand tour, as weekly parts split at the rest days.
  - A one-day race (Paris–Roubaix, Ronde van Vlaanderen, Milano–Sanremo):
    one flight over its climbs, cobbled and gravel sectors and towns in
    race order. Tick **Land along the way** to make it a tour of short
    legs between the fields along the course. The course is approximate:
    what the race rides more than once is passed only where it comes last.
  - A stage with no airport for your aircraft near its start or finish is
    left out, and the card says so: the Tour of Guangxi has none for a
    light piston aircraft.
- **Tour catalog**: tours that other pilots share. Search, look inside a
  tour before downloading it, and fly it reversed if you like. A catalog
  is the address of an index file; add more under **Catalogs**, and
  **Refresh the lists** to fetch them again.
