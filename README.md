# X-Plane Tour Generator

IVAO-style tours for single-player X-Plane 12: generate a tour, fly it, and
have every leg validated automatically from your own flight. Built for the
author's own use first; community sharing comes after the MVP.

The application is not an X-Plane plugin. It is a local Node.js server
packaged as one Windows `.exe` with a tray icon; the UI opens in a Google
Chrome window in app mode (Edge when Chrome is missing). A small companion
plugin on the X-Plane SDK connects the simulator to it.

## Requirements

- Windows 11 (Linux runs the core and tests; packaging after the MVP)
- Node.js 24 or newer
- X-Plane 12.4.4 or newer (airport data and the simulator link)

## Commands

| Command                  | What it does                                                    |
| ------------------------ | --------------------------------------------------------------- |
| `npm install`            | Install dependencies                                            |
| `npm run dev`            | Build the UI and run the server from source (logs to console)   |
| `npm run dev:web`        | UI with hot reload (proxies `/api` to a running `npm run dev`)  |
| `npm run check`          | Typecheck, lint, formatting check, and tests (what CI runs)     |
| `npm run build:tray`     | Compile the Windows tray helper with the built-in `csc.exe`     |
| `npm run build:sea`      | Build `dist/XTourGenerator.exe` (single executable, no console) |
| `npm run plugin:build`   | Build the X-Plane companion plugin                              |
| `npm run plugin:install` | Install the plugin into the X-Plane folder                      |

The application also installs and updates the plugin itself: Simulator card,
"Install the plugin" (X-Plane closed). It carries the plugin built with
`npm run plugin:build`; `npm run build:server` copies it into `dist/plugin/`.

Executable switches: `--no-window`, `--no-tray`, `--log-to-console`.

### MCP server

`node --import tsx apps/cli/src/main.ts mcp` runs the MCP server on
standard input and output, over the airport database and the tour library
the application keeps (start the application once to build them). Claude
Code picks it up from `.mcp.json` in this folder (approve the server when
asked). Tools: `search_airports`, `get_airport`, `generate_candidates`,
`get_alternates`, `save_tour`, `list_tours`, `get_tour`, `edit_tour`,
`update_tour`, `copy_tour`, `export_tour` (FMS plans into X-Plane's
`Output\FMS plans`, or a `.xtour` package into
`%LOCALAPPDATA%\XTourGenerator\exports\`). A changed tour keeps the version
it replaced in the library's history; deleting and importing stay in the UI.
`XTOUR_XPLANE` overrides the X-Plane folder from the settings.

`npx tsx scripts/try-generator.ts <database file> [preset]` prints the test
tours for a database file without saving anything.

## Layout

```text
apps/server/     local server, tray, single instance, SEA entry point
apps/web/        React UI served by the server; map base layers in public/basemap
apps/cli/        headless command line `xtg`; hosts the MCP server
packages/api/    application API shared by server, CLI and MCP: Zod inputs, provenance
packages/core/   domain types and pure logic (airports, search filters, geo, generator, i18n)
packages/data/   apt.dat parser, OurAirports, SQLite database and search
packages/platform/ OS specifics: platform, data folders, UI window
packages/xplane/ X-Plane installation, scenery_packs.ini, plugin link
data/            shipped data: the OurAirports snapshot
locales/         built-in translations (en is the source, uk)
scripts/         build scripts (server bundle, tray helper, single executable)
docs/            design notes and glossary
```

Tests live next to the code they test, in `__tests__` folders.

## Where the application keeps its files (Windows)

- Settings: `%APPDATA%\XTourGenerator\settings.json`
- Data, logs, user locales: `%LOCALAPPDATA%\XTourGenerator\`
  (`logs\server.log`, `locales\<lang>\common.json`)
- Airport database: `%LOCALAPPDATA%\XTourGenerator\airports.sqlite`; a
  downloaded OurAirports snapshot in `ourairports\`
- Tour library: `%LOCALAPPDATA%\XTourGenerator\tours\<id>.json`; earlier
  versions in `tours\history\<id>\`, deleted tours in `tours\trash\`
- FMS plans: `<X-Plane 12>\Output\FMS plans\<tour>-<leg>-<from>-<to>.fms`

## Engineering principles

Literate programming, SOLID, clean code, and no magic values. Every module starts with a comment explaining its
purpose and place in the tour loop.
