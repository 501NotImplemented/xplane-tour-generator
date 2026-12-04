// Development helper: copies the locally built plugin into X-Plane 12.
//
// The X-Plane folder comes from the application's settings
// (xplane.installationPath), or from the first argument. X-Plane must not be
// running, because Windows locks a loaded .xpl. The application writes the
// plugin's connection.json on its next start. The application installs the
// plugin too (Simulator card, after the user confirms; M6); this script stays
// for quick copies during plugin development.
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const platformFolder = { win32: 'win_x64', linux: 'lin_x64' }[process.platform];
if (platformFolder === undefined) throw new Error(`Unsupported platform: ${process.platform}`);

const built = path.join(
  root,
  'apps',
  'xplane-plugin',
  'build',
  'XTourGenerator',
  platformFolder,
  'XTourGenerator.xpl',
);
if (!existsSync(built)) throw new Error('Build the plugin first: npm run plugin:build');

const xplaneRoot = process.argv[2] ?? installationFromSettings();
if (!xplaneRoot || !existsSync(path.join(xplaneRoot, 'Resources', 'plugins'))) {
  throw new Error('X-Plane folder unknown: pass it as an argument or start the application once.');
}

const targetFolder = path.join(
  xplaneRoot,
  'Resources',
  'plugins',
  'XTourGenerator',
  platformFolder,
);
mkdirSync(targetFolder, { recursive: true });
copyFileSync(built, path.join(targetFolder, 'XTourGenerator.xpl'));
console.log(`Plugin installed into ${targetFolder}`);
console.log('Start (or restart) the application so it writes connection.json, then start X-Plane.');

function installationFromSettings() {
  const configRoot =
    process.platform === 'win32'
      ? path.join(
          process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'),
          'XTourGenerator',
        )
      : path.join(
          process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'),
          'xtour-generator',
        );
  try {
    const settings = JSON.parse(readFileSync(path.join(configRoot, 'settings.json'), 'utf8'));
    return settings?.xplane?.installationPath ?? undefined;
  } catch {
    return undefined;
  }
}
