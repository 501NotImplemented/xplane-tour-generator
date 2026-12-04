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

Executable switches: `--no-window`, `--no-tray`, `--log-to-console`.

## Layout

```text
apps/server/     local server, tray, single instance, SEA entry point
apps/web/        React UI served by the server; map base layers in public/basemap
packages/core/   domain types and pure logic (airports, search filters, geo, i18n)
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

## Engineering principles

Literate programming, SOLID, clean code, and no magic values. Every module starts with a comment explaining its
purpose and place in the tour loop.
