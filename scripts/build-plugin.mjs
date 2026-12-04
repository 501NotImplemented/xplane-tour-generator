// Configures and builds the X-Plane plugin (apps/xplane-plugin) in Release.
//
// Uses `cmake` from PATH when present; on Windows it otherwise takes the CMake
// that ships with Visual Studio (found with vswhere), so a Visual Studio or
// Build Tools install with the C++ workload is all that is needed.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'apps', 'xplane-plugin');
const build = path.join(source, 'build');

const cmake = findCmake();
const configure = ['-S', source, '-B', build, '-DCMAKE_BUILD_TYPE=Release'];
if (process.platform === 'win32') configure.push('-A', 'x64');
execFileSync(cmake, configure, { stdio: 'inherit' });
execFileSync(cmake, ['--build', build, '--config', 'Release'], { stdio: 'inherit' });

function findCmake() {
  try {
    execFileSync('cmake', ['--version'], { stdio: 'ignore' });
    return 'cmake';
  } catch {
    // not on PATH
  }
  if (process.platform !== 'win32') throw new Error('CMake not found on PATH.');
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe',
  );
  const installation = execFileSync(
    vswhere,
    [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath',
    ],
    { encoding: 'utf8' },
  ).trim();
  const bundled = path.join(
    installation,
    'Common7',
    'IDE',
    'CommonExtensions',
    'Microsoft',
    'CMake',
    'CMake',
    'bin',
    'cmake.exe',
  );
  if (!existsSync(bundled)) throw new Error('CMake not found on PATH or in Visual Studio.');
  return bundled;
}
