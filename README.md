# X-Plane Tour Generator

**A reason to take off, and a plan worth flying.** It plans multi-leg
trips across real airports for X-Plane 12, starts each leg in the
simulator with one click, and keeps a logbook of where you have been.

[![Latest release](https://img.shields.io/github/v/release/501NotImplemented/xplane-tour-generator)](https://github.com/501NotImplemented/xplane-tour-generator/releases)
![Windows 11](https://img.shields.io/badge/Windows-11-0078D4)
![Linux](https://img.shields.io/badge/Linux-x86--64-FCC624)
![X-Plane 12](https://img.shields.io/badge/X--Plane-12.4.4%2B-1F5FA6)
![Nine languages](https://img.shields.io/badge/languages-9-6C757D)

![Plan: a loop of five legs from Innsbruck on the map](docs/help/images/tabs/plan-tour.jpg)

There are no missions, no scores to chase, no timers and no
leaderboards. You decide where to fly; the app does the homework: legs
that suit your aircraft, airports that exist in your scenery,
alternates, the weather now, and what is worth seeing on the way. Then
you fly it your way.

**Contents:** [Why](#why-simmers-use-it) ·
[The app at a glance](#the-app-at-a-glance) · [Plan](#plan) ·
[Fly](#fly) · [Logbook](#your-logbook-not-a-referee) ·
[Share](#share) · [AI assistant](#plan-with-an-ai-assistant-optional) ·
[Get it](#get-it) · [Help, tab by tab](docs/help/README.md)

## Why simmers use it

- **"Where should I fly tonight?"** Pick a base and an aircraft and get
  a handful of routes to choose from, each with distances, times,
  runways, alternates and a short description. Or press **Surprise Me**.
- **Routes that fit the aircraft.** Grass strips for a Cub, short fields
  for a STOL, regional airports for a light single, long runways for a
  jet, water for a floatplane, helipads for a helicopter. Or check every
  runway against your own aircraft's Little Navmap performance file.
- **Real data only.** Airports come from your own X-Plane installation
  and OurAirports. Photos, sights and facts come from named sources and
  are credited. When something is not known, the app says so instead of
  making it up.
- **Your scenery counts.** The app sees which airports have custom
  scenery installed and can prefer them. An airport a tour needs that
  X-Plane does not have is flagged, so you can add its scenery first.
  Point it at your folder of downloads, and it plans tours to scenery you
  have not installed yet and says which packs to install.

## The app at a glance

Six sections; the bigger ones have tabs at the top.

| Section                                               | What it is for                                                                                                                                                             |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [**Plan**](docs/help/plan.md)                         | **Tour**: loops, point to point, hub and spoke, Surprise Me, the $100 hamburger, fly to an event. **Grand tour**, **Airline** and **Ferry** in their own tabs.             |
| [**Tours**](docs/help/tours.md)                       | Your library with filters (my aircraft, only what is on the map), your **Grand tours**, and the **Catalog**: cycling races and tours shared by others. One import for all. |
| [**Fly**](docs/help/fly.md)                           | The next leg, one click to start it in X-Plane, and the link to the simulator.                                                                                             |
| [**Logbook**](docs/help/logbook.md)                   | Every flight in one list with replay; **Statistics** with your passport of countries; **Badges** for what you fly.                                                         |
| [**Airport database**](docs/help/airport-database.md) | Search and filter every airport the app knows, on the map.                                                                                                                 |
| [**Settings**](docs/help/settings.md)                 | What is still to set up, theme, route score, where your files are, the openAIP key, the companion, **Aircraft profiles**.                                                  |

Each section's guide, with pictures, is linked from its name.

**My aircraft.** Pick your aircraft once, a profile or just a class,
and planning, the ferry planner and the tour list all use it.

## Plan

- **World VFR tours, ready to fly:** at least one VFR tour for every
  country X-Plane has an airfield in, plus themed routes such as Route 66,
  coast to coast, the Aéropostale line, the music of Bach and Chopin, the
  Azores clippers, the Klondike or the Colorado Plateau, 289 in all and most of them loops, leg by leg past castles, volcanoes
  and the places of aviation history, with briefings in English and
  Ukrainian.
- **Kinds of trips:** loops from a home base, point to point, hub and
  spoke, or your own route built from the best pieces of several
  suggestions.
- **Tour series:** a set of tours from one template.
- **Grand tours:** every airport of a country, or of an area you draw on
  the map, split into parts and ticked off as you go.
- **Airline tours:** browse the airlines, open one to see its routes in
  a table and on the map (VRS standing data, or OpenFlights for airlines
  long gone), and fly them chained leg after leg or as out-and-backs from
  the hub. By default each route gets the aircraft the airline would use:
  a jet for an airliner route, a regional turboprop for a short hop, the
  very types an old airline flew. A timetable read from a scan, or a
  list you paste, works too, with the printed days and times.
- **Fly to an event.** Choose an airshow or fly-in from the built-in
  calendar (AirVenture, AERO Friedrichshafen, RIAT, Duxford, Avalon and
  more than 30 others) or add your own. The trip lands the day before
  it opens; friends flying in from different airports each get a tour.
- **Across borders.** Legs into another country go through an airport
  of entry, as they would in real life (Schengen aware).
- **IFR when you want it.** For airliners and turboprops, each leg can
  get a real route from X-Plane's navdata: departure runway, SID,
  airways, STAR and approach.
- **Ferry flights:** one aircraft from A to B in as few legs as its fuel
  allows, with reserves, stops for fuel and customs, and alternates.
- **Cycling races:** the Tour de France, the Giro, the Vuelta and the
  rest of the UCI World Tour as flying tours, a leg for each stage; the
  one-day classics (Paris–Roubaix, Ronde van Vlaanderen, Milano–Sanremo)
  as one flight over the course or with landings along it.
- **$100 hamburger:** short out-and-backs to fields with somewhere to
  eat.
- **Weather check:** each leg's departure and arrival against the TAFs,
  VFR or IFR minima, before you choose.
- **On the map:** airspaces along the way, VFR reporting points and
  sights for each leg. Add or remove stops by clicking airports.

## Fly

- **Fly this leg:** one click puts your aircraft at the departure, at a
  parking spot that suits it, at the planned time, with real weather and
  the flight plan loaded in the FMS/GPS. It does not end a flight under
  way unless you say so.
- **Works with your tools:** FMS plans for X-Plane, Little Navmap plans
  (export, open a leg, import), SimBrief links.
- **Tour from a folder:** put a tour's flight plans in a folder, one per
  leg, and pick it. The legs fall into the order flown by their airports,
  legs already in your logbook are marked flown, and picking the folder
  again updates the tour.
- **Companion:** the current leg, the destination's runways, frequencies
  and weather, and the checklist on a tablet or phone, or in a window
  inside X-Plane (VR too).
- **A booklet to print** or keep on a tablet: a cover photo, a route
  map, the legs table, a card for each leg and a checklist.
- **Online:** each leg's flight plan opens IVAO's form already filled
  in; you sign in and file it yourself.

## Your logbook, not a referee

The app quietly records your flights from taxi to full stop, so a
finished leg is ticked off without any paperwork. Pauses, time
acceleration and replays are fine. Landing at an alternate counts as a
diversion. A leg saved as a situation in X-Plane and continued another day
counts as one flight. A leg you flew without recording can simply be marked as
flown. Recording can be switched off in one click.

- **X-Plane's own logbook** is read too, from the installation or from
  any file or folder you point it at, and so are the X-Plane flights in
  Little Navmap's logbook.
- **Replay** a recorded flight on the map, and see how closely it
  followed the planned leg.
- **Statistics:** hours, landings, distance, airports, countries and
  regions, by aircraft and by year, with a map of everywhere you have
  been.
- **Passport:** a stamp for every country you have landed in, with the
  day and airport of the first landing, and how many countries of each
  continent you have.
- **Badges:** 76 of them, for airports, landings, aircraft and places,
  each with up to six levels. Share your figures, route map and stamps as
  one picture.

Rules such as an altitude band or a touchdown rate exist only when a
tour's author adds them. Your own trips have none unless you ask.

## Share

- **Community catalog:** browse tours made by other pilots, look inside
  one before downloading it, and fly it in reverse if you like.
- **Write your own:** a name, a briefing with live airport facts, a
  cover photo, the scenery you recommend. Publish it as a single file.
- **Grand tours travel as one package**, with a booklet of their own.

## Plan with an AI assistant (optional)

If you use Claude or another assistant that speaks MCP, it can plan
with the app for you: "a week of grass strips in western Ukraine for a
Super Cub, back home every evening". It uses the same airports, rules
and library as the app. Nothing in the app needs an AI to work.

## Get it

1. You need X-Plane 12.4.4 or newer, and Windows 11 or 64-bit Linux
   with Google Chrome or Chromium.
2. Download the latest release from the
   [Releases page](https://github.com/501NotImplemented/xplane-tour-generator/releases):
   the `-windows.zip` or the `-linux.tar.gz`, and unpack it.
3. On Windows, run `XTourGenerator.exe`. The app lives in the tray, opens
   in its own window and offers to install its small X-Plane plugin.
   Keep `XTourTray.exe` beside it: the app starts it for the tray icon.
4. On Linux, run `./xtour-generator` from a terminal. There is no tray
   icon: the app runs while the terminal does, and Ctrl+C quits it.

The Linux build is new. The file and folder picker is Windows-only for
now (type the path in), and printing a tour booklet to PDF, reading
X-Plane's logbooks and finding Little Navmap's plan folder have not been
tested on Linux yet.

Your tours, flights and settings stay on your computer. The app goes
online for map tiles, weather, photos and the catalog, and works without
an account. In English, German, French, Spanish, Italian, Brazilian
Portuguese, Polish, Czech and Ukrainian.

A first tour step by step, and a guide to every tab, with pictures:
[docs/help](docs/help/README.md).
What is new in each version: [CHANGELOG.md](CHANGELOG.md). Building from
source: [docs/development.md](docs/development.md).
