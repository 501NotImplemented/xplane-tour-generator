// The release archive of the platform it runs on (plan, section 2,
// "Packaging"): the single executable with a short guide and the
// third-party notices.
//
//   Windows: dist/release/XTourGenerator-<version>-windows.zip
//     XTourGenerator.exe
//     XTourTray.exe        (the tray icon; started by the program, kept beside it)
//     README.txt
//     THIRD-PARTY-NOTICES.txt
//
//   Linux:   dist/release/XTourGenerator-<version>-linux.tar.gz
//     XTourGenerator-<version>/xtour-generator   (executable)
//     XTourGenerator-<version>/README.txt
//     XTourGenerator-<version>/THIRD-PARTY-NOTICES.txt
//
// Run after `npm run build:sea` (`npm run package` does both). The
// executable must carry the X-Plane plugin, so build it first
// (`npm run plugin:build`); the script refuses otherwise.
import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const isWindows = process.platform === 'win32';
if (!isWindows && process.platform !== 'linux') {
  fail(`No release archive for ${process.platform}: Windows and Linux only.`);
}
// Keep in step with scripts/build-sea.mjs.
const executableName = isWindows ? 'XTourGenerator.exe' : 'xtour-generator';
const executable = path.join(dist, executableName);

const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const applicationConstants = readFileSync(
  path.join(root, 'packages', 'core', 'src', 'application.constants.ts'),
  'utf8',
);
if (!applicationConstants.includes(`version: '${version}'`)) {
  fail(`package.json says ${version}; application.constants.ts must say the same.`);
}
if (process.env.XTOUR_PERSONAL === '1') {
  fail('XTOUR_PERSONAL is set: personal features must not go into a public release.');
}
if (!existsSync(executable)) fail(`No dist/${executableName}: run npm run build:sea first.`);
const trayHelperName = 'XTourTray.exe';
const trayHelper = path.join(dist, trayHelperName);
if (isWindows && !existsSync(trayHelper)) {
  fail(`No dist/${trayHelperName}: run npm run build:tray, then npm run build:sea.`);
}
if (!existsSync(path.join(dist, 'plugin', 'plugin.json'))) {
  fail('The executable carries no X-Plane plugin: run npm run plugin:build, then build again.');
}

// The packages whose code ends up in the executable or the page.
const ShippedWorkspaces = [
  'apps/server',
  'apps/web',
  'packages/core',
  'packages/data',
  'packages/api',
  'packages/platform',
  'packages/xplane',
];

/** Node's lookup: node_modules/<name>/package.json here or in a parent folder. */
function packageManifest(name, from) {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return candidate;
    if (path.dirname(folder) === folder) fail(`Cannot find the package ${name}.`);
  }
}

/** Third-party packages the workspaces depend on, with everything they pull in. */
function shippedPackages() {
  const found = new Map();
  const visit = (name, from) => {
    if (name.startsWith('@xtour/') || found.has(name)) return;
    const manifestPath = packageManifest(name, from);
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    found.set(name, {
      version: manifest.version,
      license: typeof manifest.license === 'string' ? manifest.license : 'see the package',
    });
    for (const dependency of Object.keys(manifest.dependencies ?? {})) {
      visit(dependency, path.dirname(manifestPath));
    }
  };
  for (const workspace of ShippedWorkspaces) {
    const folder = path.join(root, workspace);
    const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
    for (const dependency of Object.keys(manifest.dependencies ?? {})) visit(dependency, folder);
  }
  return [...found.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const DataAndRuntime = `Runtime, data and services
--------------------------
Node.js (MIT): the runtime inside ${executableName}.
X-Plane SDK 4.3 (Laminar Research) and nlohmann/json (MIT): the X-Plane plugin.
Natural Earth (public domain): the offline base map.
OurAirports (public domain): airport types, countries and names.
OpenTopoMap (CC-BY-SA; data OpenStreetMap contributors, SRTM): the online
  topographic base map, loaded only while the map is viewed.
World Magnetic Model 2025 (NOAA, public domain), through magvar.
Airport data is read from your own X-Plane installation; none is shipped.`;

function notices() {
  const lines = shippedPackages().map(
    ([name, { version: packageVersion, license }]) => `${name} ${packageVersion} — ${license}`,
  );
  return `X-Plane Tour Generator ${version}: third-party notices

${DataAndRuntime}

Fonts
-----
B612 Mono (Airbus, Intactile Design):
SIL Open Font License 1.1.

Packages
--------
${lines.join('\n')}
`;
}

const WindowsGuide = `X-Plane Tour Generator ${version}

IVAO-style tours for single-player X-Plane 12: generate a tour, start each
leg in X-Plane, and have it validated automatically from your own flight.

Start
  Double-click XTourGenerator.exe. Windows may warn that the program is
  unsigned: choose "More info", then "Run anyway". A tray icon appears and
  the window opens in Chrome (or Edge). Closing the window keeps the
  application running for the recorder; quit from the tray icon.
  Keep XTourTray.exe in the same folder: the program starts it for the
  tray icon, and without it there is no icon to quit from.

First steps
  1. Airports: the database is built from your X-Plane installation on the
     first start (about half a minute).
  2. Fly, Simulator: install the X-Plane plugin, with X-Plane closed.
  3. Plan: choose a test tour, or plan your own, and save it as a tour.
  4. Tours: open it, choose "Fly this tour", then "Fly this leg".

Needs
  Windows 11, X-Plane 12.4 or newer, Google Chrome or Microsoft Edge.

Your files
  Settings:            %APPDATA%\\XTourGenerator\\
  Tours, flights, log: %LOCALAPPDATA%\\XTourGenerator\\
  Removing the program: quit it, delete XTourGenerator.exe and
  XTourTray.exe, the two folders above, and
  Resources\\plugins\\XTourGenerator in X-Plane.
`;

const LinuxGuide = `X-Plane Tour Generator ${version}

IVAO-style tours for single-player X-Plane 12: generate a tour, start each
leg in X-Plane, and have it validated automatically from your own flight.

Start
  In a terminal, in this folder:  ./xtour-generator
  The window opens in Google Chrome or Chromium (or, without them, in your
  default browser). There is no tray icon on Linux: the application runs
  while the terminal does, and closing the window keeps it running for the
  recorder. Run it again to reopen the window; press Ctrl+C in the
  terminal to quit.

First steps
  1. Airports: the database is built from your X-Plane installation on the
     first start (about half a minute).
  2. Fly, Simulator: install the X-Plane plugin, with X-Plane closed.
  3. Plan: choose a test tour, or plan your own, and save it as a tour.
  4. Tours: open it, choose "Fly this tour", then "Fly this leg".

Needs
  64-bit Linux (x86-64, glibc 2.28 or newer), X-Plane 12.4 or newer,
  Google Chrome or Chromium.

Not yet on Linux
  The file and folder picker is Windows-only for now: type the path in.
  Not yet tested on Linux: printing a tour booklet to PDF, reading
  X-Plane's logbooks, finding Little Navmap's plan folder.

Your files
  Settings:            ~/.config/xtour-generator/
  Tours, flights, log: ~/.local/share/xtour-generator/
  Removing the program: quit it, delete this folder, the two folders
  above, and Resources/plugins/XTourGenerator in X-Plane.
`;

const release = path.join(dist, 'release');
mkdirSync(release, { recursive: true });
const archive = isWindows ? writeWindowsZip() : writeLinuxTarball();
console.log(`Wrote ${path.relative(root, archive)}`);

function writeWindowsZip() {
  const crlf = (text) => text.replace(/\r?\n/g, '\r\n');
  const zipFile = path.join(release, `XTourGenerator-${version}-windows.zip`);
  writeFileSync(
    zipFile,
    zipSync(
      {
        [executableName]: readFileSync(executable),
        [trayHelperName]: readFileSync(trayHelper),
        'README.txt': strToU8(crlf(WindowsGuide)),
        'THIRD-PARTY-NOTICES.txt': strToU8(crlf(notices())),
      },
      { level: 9 },
    ),
  );
  return zipFile;
}

/** The system tar keeps the executable bit, which a zip would lose. */
function writeLinuxTarball() {
  const folderName = `XTourGenerator-${version}`;
  const staging = path.join(release, 'linux');
  const folder = path.join(staging, folderName);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  copyFileSync(executable, path.join(folder, executableName));
  chmodSync(path.join(folder, executableName), 0o755);
  writeFileSync(path.join(folder, 'README.txt'), LinuxGuide);
  writeFileSync(path.join(folder, 'THIRD-PARTY-NOTICES.txt'), notices());
  const tarball = path.join(release, `${folderName}-linux.tar.gz`);
  execFileSync('tar', ['-czf', tarball, '--owner=0', '--group=0', '-C', staging, folderName], {
    stdio: 'inherit',
  });
  rmSync(staging, { recursive: true, force: true });
  return tarball;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
