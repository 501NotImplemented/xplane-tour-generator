// Compiles the Windows tray helper (apps/server/tray-helper/TrayHelper.cs) with
// the C# compiler of the .NET Framework 4 that ships with every Windows
// installation, so no SDK is needed. On other platforms there is nothing to do.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

if (process.platform !== 'win32') {
  console.log('Tray helper: skipped (Windows only).');
  process.exit(0);
}

const root = path.resolve(import.meta.dirname, '..');
const windowsDirectory = process.env.SystemRoot ?? 'C:\\Windows';
const compiler = path.join(
  windowsDirectory,
  'Microsoft.NET',
  'Framework64',
  'v4.0.30319',
  'csc.exe',
);
if (!existsSync(compiler)) throw new Error(`C# compiler not found: ${compiler}`);

const source = path.join(root, 'apps', 'server', 'tray-helper', 'TrayHelper.cs');
// The application icon (scripts/build-icon.mjs): the tray shows it, and it
// is the helper's own file icon.
const icon = path.join(root, 'apps', 'server', 'tray-helper', 'app.ico');
const outputDirectory = path.join(root, 'apps', 'server', 'build', 'tray');
mkdirSync(outputDirectory, { recursive: true });
const output = path.join(outputDirectory, 'XTourTray.exe');

// Up to date: nothing to do. This also lets a build run while the
// application, and so the helper, is running.
const newestInput = Math.max(statSync(source).mtimeMs, statSync(icon).mtimeMs);
if (existsSync(output) && statSync(output).mtimeMs >= newestInput) {
  console.log(`Tray helper is up to date: ${output}`);
  process.exit(0);
}

// A running helper cannot be overwritten, but it can be renamed away.
if (existsSync(output)) {
  const previous = `${output}.old`;
  rmSync(previous, { force: true });
  renameSync(output, previous);
}

execFileSync(
  compiler,
  [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    `/out:${output}`,
    `/win32icon:${icon}`,
    `/resource:${icon},app.ico`,
    '/reference:System.Windows.Forms.dll',
    '/reference:System.Drawing.dll',
    source,
  ],
  { stdio: 'inherit' },
);
console.log(`Tray helper written to ${output}`);
