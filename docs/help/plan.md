# Plan

Everything that makes a new trip. Four tabs at the top of the side
panel: **Tour**, **Grand tour**, **Airline** and **Ferry**. The map on
the right shows what the panel is working on; click an airport on it for
its name, runways and two shortcuts, **Depart from here** and **$100
hamburger from here**.

[Help home](README.md) · **Plan** · [Tours](tours.md) · [Fly](fly.md) ·
[Logbook](logbook.md) · [Airport database](airport-database.md) ·
[Settings](settings.md)

While there are no airports to plan with yet, a line at the top says
why: X-Plane was not found (with **Choose the folder**), the airports are
still being read, or reading them failed. Until then the planner's
buttons stay off.

## Tour

![Plan → Tour: a loop of five legs from Innsbruck](images/tabs/plan-tour.jpg)

Plans one tour of several legs.

- **Route pattern.** _Loop from a base_ flies out and comes back to the
  departure. _From A to B_ ends somewhere else. _Hub and spoke_ flies
  out and back from one airport to several others.
- **Departure airport.** Type a name, a city, an ICAO or an IATA code
  and pick from the list. **Continue from …** fills in the airport where
  your last flight ended.
- **Stops** is the number of airports between the start and the end.
- **My aircraft** is a class (light piston, STOL, floatplane, jet and so
  on) or one of your aircraft profiles. The line under it says what the
  class means for the route: leg lengths, the runways it can use, the
  cruise speed.
- **More options** holds the rest: the planned date and time, places the
  route must pass, a preference for sights along the way, clearing
  customs at borders, airports with installed scenery only, and a seed to
  get the same route again. The **i** next to an option explains it.

**Generate** makes several candidate routes and shows the best first.
Under it are the score and its parts (leg lengths, variety, scenery,
small fields, alternates, spread, daylight, sights), and a table of the
legs with distance, course, time and a suggested altitude (with **\*** until the
ground under the leg is known: open the leg to look it up).

- **Surprise me** picks the pattern, the stops and the area for you.
- **$100 Hamburger** plans short out-and-back flights from the departure
  to fields with somewhere to eat.
- **Check the weather** compares each leg's departure and arrival with
  its TAF; **Check the airspaces** lists the airspaces each leg crosses.
- **Keep this variant and time** brings the same route back later.
- Give the tour a name and **Save as tour**. It then appears under
  [Tours](tours.md).

### Downloaded scenery

Once you have chosen a folder of downloaded scenery in
[Settings → Files](settings.md#files), the forms of the planner have the
choice **Downloaded scenery**:

- **Prefer these airports** (the default): the route stops at airports from that
  folder where your aircraft and the other options allow.
- **Only them**: no other stops. Together with **installed scenery only**,
  either kind.
- **Ignore them**: as if there were no folder.

Under a route, **Scenery to install before the flight** names the airports
and the pack of each. Install the packs the usual way and press **Refresh
airport database**: the note goes away. Some of these airports are not in
X-Plane at all until then. It cannot load a flight plan with such an
airport, and **Export** and **Fly this leg** warn you.

## Grand tour

![Plan → Grand tour: every public airport in Poland, worked out](images/tabs/plan-grand-tour.jpg)

Flies to every airport of a country, of some of its regions, or of an
area you draw on the map, split into parts you fly one after another.

- **Every airport of an area** or **Tours from a template**. _Start from
  an example_ fills the form with a ready set-up, such as every airport
  in Ukraine.
- **Country**, or **Draw on the map**: click the corners of an area,
  **Undo corner** to take one back, **Clear area** to start again.
- **Aircraft type** and **Home airport**.
- **Parts**: every N legs, by flying hours, or one per region.
- **Return home at the end**, **Skip airports already visited**, **Only
  airports with installed scenery**, **Clear customs at the border**.

**Generate** counts the airports, parts, legs, distance and hours.
Tick regions to fly only those. Name it and **Create**: each part becomes
an ordinary tour, and the grand tour is listed under
[Tours → Grand tours](tours.md#grand-tours).

## Airline

![Plan → Airline: LOT's routes through Warsaw on the map](images/tabs/plan-airline.jpg)

Flies a real airline's routes.

- The list shows **Current airlines** (VRS standing data) and **Historic
  airlines** (OpenFlights, 2014). Search by name, ICAO or IATA code.
  For historic airlines, **Only with routes** (on at first) hides the
  many airlines the data has no routes for. An airline whose routes give no base shows its hub
  on Wikidata, marked _WD_.
- **My schedules** reads your own copy of the free Random Flight Database
  program: choose its archive (`Random Flight Database.zip`) or its
  `Database.db` once. Its airlines then come with their flights: number,
  weekdays and departure time (local time at the departure airport). A
  tour from them leaves each leg on the airline's next day and at its
  time; the arrival is worked out from the flight time. The file stays on
  your computer.
- **Read OpenSky flight lists** does the same from OpenSky Network's
  monthly flight lists (2019–2022), which you download yourself:
  1. Download one or more `flightlist_YYYYMMDD_YYYYMMDD.csv.gz` files
     (150–220 MB each) from <https://zenodo.org/records/7923702>.
  2. The data is OpenSky Network's, under its terms
     (<https://opensky-network.org/about/terms-of-use>): non-commercial use
     only, and not to be passed on. It stays on your computer.
  3. Put the files in one folder (one to three months are enough; each
     takes a minute or two to read) and choose that folder.

  Each callsign and route seen at least twice becomes a flight on the
  weekdays it was seen, leaving at the time it was most often first seen,
  in UTC: near the real departure, not to the minute. Airlines are named
  from the airline list when it is downloaded. OpenSky does not always
  find both airports, so some routes are missing, most of all where it
  has few receivers.

- Open an airline to see its routes in a table and on the map, with the
  hubs and the number of flights on each route.
- **Aircraft**: _As the airline's fleet_ gives each route its own
  aircraft (a jet for an airliner route, a regional turboprop for a short
  hop, a smaller aircraft for a short runway); or choose one class for
  all of them.
- **Only routes through the hubs** keeps the network around its hubs.
  Tick the routes you want, then **Plan a tour**: chained leg after leg,
  or out and back from the hub.
- **Your own routes** takes a list you paste, and **Timetable from a
  picture** reads a scanned timetable with its days and times.
- **Timetables of Ukrainian airports** (in Timetable from a picture)
  come with the app: the departures of 20 Ukrainian airports, a season
  each, 1975–2021, from the archived airline schedules on
  [VEKTARO](https://vektaro.in.ua/). Choose the airport, open a season to
  see its board, and **Plan a tour** to fly its routes on their days and
  at their times (UTC). Each season has only some flights of a few
  airlines. Changes you make to one are saved as your own timetable.

## Ferry

![Plan → Ferry: a King Air from Innsbruck to Reykjavík with a stop in Aberdeen](images/tabs/plan-ferry.jpg)

A ferry flight takes one aircraft from A to B to deliver it: to a new
owner, to maintenance or to another base, with no passengers or cargo.
The trip is often longer than the aircraft flies on one tank, so it stops
to refuel. The planner cuts the route into legs that each fit the fuel
with the reserve on top, with as few stops as it can.

- **From** and **To**.
- **My aircraft** is one of your [aircraft profiles](settings.md#aircraft-profiles):
  the ferry needs its fuel, fuel flow and cruise speed.
- **Final reserve** in minutes, **Contingency** as a share of trip fuel,
  and **Flying hours a day**.

**Plan the ferry** gives a briefing: each leg with its distance, time,
fuel for the trip, reserve, fuel needed at the start and left on landing,
and alternates; the stops and why they were chosen (fuel, customs); and
the assumptions, such as still air. It is a plan, not a dispatch: check
fuel, permits and weather yourself.
