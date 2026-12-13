# Development

Building, running and finding your way around the code. What the
application does for a pilot is in the [README](../README.md).

## Requirements

- Windows 11 or Linux (the tray helper and the path picker are Windows
  only; on Linux the application runs without them)
- Node.js 24 or newer (to build and run from source)
- X-Plane 12.4 or newer

## Commands

| Command                  | What it does                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------- |
| `npm install`            | Install dependencies                                                                                 |
| `npm run dev`            | Build the UI and run the application from source                                                     |
| `npm run dev:personal`   | The same, with the author's personal features (never released)                                       |
| `npm run dev:web`        | UI with hot reload (next to a running `npm run dev`)                                                 |
| `npm run check`          | Typecheck, lint, formatting and tests (what CI runs)                                                 |
| `npm run build:sea`      | Build `dist/XTourGenerator.exe` and `dist/XTourTray.exe` beside it (`dist/xtour-generator` on Linux) |
| `npm run package`        | Build it and the release archive in `dist/release`                                                   |
| `npm run plugin:build`   | Build the X-Plane plugin                                                                             |
| `npm run plugin:install` | Install the plugin into X-Plane (the application can do it too)                                      |

The executable takes `--no-window`, `--no-tray` and `--log-to-console`.

### MCP server

Claude Code picks up the MCP server from `.mcp.json` in the repository root
(approve it when asked). It works on the airport database and tour library
of the application, so start the application once first. With it a model
can search airports, generate and save tours, join pieces of candidates
into a hybrid, edit tours, read the visited airports and export FMS plans
or `.xtour` packages; deleting and importing stay in the UI.
`XTOUR_XPLANE` sets the X-Plane folder. The `xplane-tour-planning` skill
in `.claude/skills` shows Claude how to plan and author tours with it.

## Where the files are

| What                                 | Where                                    |
| ------------------------------------ | ---------------------------------------- |
| Settings                             | `%APPDATA%\XTourGenerator\settings.json` |
| Personal features (author's builds)  | `%APPDATA%\XTourGenerator\personal.json` |
| Airport database, logs, translations | `%LOCALAPPDATA%\XTourGenerator\`         |
| Tours (with history and trash)       | `%LOCALAPPDATA%\XTourGenerator\tours\`   |
| Recorded flights                     | `%LOCALAPPDATA%\XTourGenerator\flights\` |
| FMS plans                            | `<X-Plane 12>\Output\FMS plans\`         |

## Code

```text
apps/server/        the application: server, tray, plugin link, recorder
apps/web/           the UI
apps/cli/           command line and MCP server
apps/xplane-plugin/ the X-Plane plugin (C++17, CMake)
packages/core/      domain logic: airports, generator, tours, flights
packages/data/      apt.dat, OurAirports, SQLite database
packages/api/       one API for the UI, the CLI and the MCP server
packages/platform/  Windows and Linux specifics
packages/xplane/    X-Plane folder, scenery packs, plugin protocol
locales/            translations (English is the source, Ukrainian)
```

Tests sit next to the code, in `__tests__` folders. Branches and releases:
[releasing.md](releasing.md); what changed: [CHANGELOG.md](../CHANGELOG.md).
