// The Windows release (plan, section 2, "Packaging"): the single executable
// in a zip with a short guide and the third-party notices.
//
//   dist/release/XTourGenerator-<version>-windows.zip
//     XTourGenerator.exe
//     README.txt
//     THIRD-PARTY-NOTICES.txt
//
// Run after `npm run build:sea` (`npm run package` does both). The
// executable must carry the X-Plane plugin, so build it first
// (`npm run plugin:build`); the script refuses otherwise.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const executable = path.join(dist, 'XTourGenerator.exe');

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
if (!existsSync(executable)) fail('No dist/XTourGenerator.exe: run npm run build:sea first.');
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
Node.js (MIT): the runtime inside XTourGenerator.exe.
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
Arsenal (Andrij Shevchenko) and B612 Mono (Airbus, Intactile Design):
SIL Open Font License 1.1.

Packages
--------
${lines.join('\n')}
`;
}

const Guide = `X-Plane Tour Generator ${version}

IVAO-style tours for single-player X-Plane 12: generate a tour, start each
leg in X-Plane, and have it validated automatically from your own flight.

Start
  Double-click XTourGenerator.exe. Windows may warn that the program is
  unsigned: choose "More info", then "Run anyway". A tray icon appears and
  the window opens in Chrome (or Edge). Closing the window keeps the
  application running for the recorder; quit from the tray icon.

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
  Removing the program: quit it, delete XTourGenerator.exe, the two folders
  above, and Resources\\plugins\\XTourGenerator in X-Plane.
`;

const crlf = (text) => text.replace(/\r?\n/g, '\r\n');
const release = path.join(dist, 'release');
mkdirSync(release, { recursive: true });
const zipFile = path.join(release, `XTourGenerator-${version}-windows.zip`);
writeFileSync(
  zipFile,
  zipSync(
    {
      'XTourGenerator.exe': readFileSync(executable),
      'README.txt': strToU8(crlf(Guide)),
      'THIRD-PARTY-NOTICES.txt': strToU8(crlf(notices())),
    },
    { level: 9 },
  ),
);
console.log(`Wrote ${path.relative(root, zipFile)}`);

function fail(message) {
  console.error(message);
  process.exit(1);
}
