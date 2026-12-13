// Turns dist/ into one executable with Node's single executable application
// (SEA) feature (plan, section 2):
//
// 1. Every file under dist/web, dist/locales, dist/ourairports, dist/areas,
//    dist/world-tours and dist/plugin becomes a SEA asset; a manifest asset
//    lists them so the server can extract them. The tray helper is not
//    embedded: it is copied beside the executable (dist/XTourTray.exe) and
//    ships beside it, as a program that writes another one to disk and
//    starts it hidden trips antivirus behaviour checks.
// 2. `node --experimental-sea-config` produces the preparation blob.
// 3. A copy of the running node binary receives the blob (postject). On
//    Windows it then gets the application's icon and version information
//    (resedit), so Explorer and Task Manager show it as the application.
// 4. On Windows, the copy is switched to the GUI subsystem so that starting
//    it opens no console window.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  rmSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  writeFileSync,
  writeSync,
  closeSync,
} from 'node:fs';
import path from 'node:path';
import * as ResEdit from 'resedit';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const isWindows = process.platform === 'win32';
const executable = path.join(dist, isWindows ? 'XTourGenerator.exe' : 'xtour-generator');

// Keep in step with AssetLayout in apps/server/src/assets.ts.
const AssetFolders = ['web', 'locales', 'ourairports', 'areas', 'world-tours', 'plugin'];
const TrayHelper = path.join(dist, 'tray', 'XTourTray.exe');
const TrayHelperBeside = path.join(dist, 'XTourTray.exe');
const ManifestKey = 'asset-manifest.json';
const SeaFuse = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const assets = {};
for (const folder of AssetFolders) {
  for (const file of listFiles(path.join(dist, folder))) {
    assets[path.relative(dist, file).split(path.sep).join('/')] = file;
  }
}
const manifestFile = path.join(dist, ManifestKey);
writeFileSync(manifestFile, JSON.stringify(Object.keys(assets)));
assets[ManifestKey] = manifestFile;

const blob = path.join(dist, 'sea-prep.blob');
const configFile = path.join(dist, 'sea-config.json');
writeFileSync(
  configFile,
  JSON.stringify(
    {
      main: path.join(dist, 'server.cjs'),
      output: blob,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
      assets,
    },
    null,
    2,
  ),
);
execFileSync(process.execPath, ['--experimental-sea-config', configFile], { stdio: 'inherit' });

copyFileSync(process.execPath, executable);
const postject = path.join(root, 'node_modules', 'postject', 'dist', 'cli.js');
execFileSync(
  process.execPath,
  [postject, executable, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', SeaFuse],
  { stdio: 'inherit' },
);

// After the injection: postject cannot read the file resedit rewrites.
if (isWindows) brandWindowsExecutable(executable);
if (isWindows) setWindowsGuiSubsystem(executable);
if (isWindows) {
  rmSync(TrayHelperBeside, { force: true });
  if (existsSync(TrayHelper)) copyFileSync(TrayHelper, TrayHelperBeside);
  else console.warn('No tray helper built (npm run build:tray): the program runs without one.');
}
console.log(`Single executable written to ${executable}`);

/**
 * Replaces node's icon and version strings with the application's. Node's
 * signature is dropped: it would no longer match the changed file anyway.
 */
function brandWindowsExecutable(file) {
  const EnglishUs = 1033;
  const UnicodeCodePage = 1200;
  const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  const icon = ResEdit.Data.IconFile.from(
    readFileSync(path.join(root, 'apps', 'server', 'tray-helper', 'app.ico')),
  );
  const exe = ResEdit.NtExecutable.from(readFileSync(file), { ignoreCert: true });
  const resources = ResEdit.NtExecutableResource.from(exe);
  // Node's own icon group, so the file's first icon is replaced.
  const iconGroup = ResEdit.Resource.IconGroupEntry.fromEntries(resources.entries)[0];
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    iconGroup?.id ?? 1,
    iconGroup?.lang ?? EnglishUs,
    icon.icons.map((item) => item.data),
  );
  const info = ResEdit.Resource.VersionInfo.fromEntries(resources.entries)[0];
  if (info !== undefined) {
    const strings = {
      FileDescription: 'X-Plane Tour Generator',
      ProductName: 'X-Plane Tour Generator',
      CompanyName: '',
      LegalCopyright: '',
      InternalName: 'XTourGenerator',
      OriginalFilename: path.basename(file),
      FileVersion: version,
      ProductVersion: version,
    };
    const languages = info.getAllLanguagesForStringValues();
    for (const language of languages.length > 0
      ? languages
      : [{ lang: EnglishUs, codepage: UnicodeCodePage }]) {
      info.setStringValues(language, strings);
    }
    info.setFileVersion(version);
    info.setProductVersion(version);
    info.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(exe);
  writeFileSync(file, Buffer.from(exe.generate()));
}

function listFiles(directory) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

// The PE optional header's Subsystem field: 2 = Windows GUI, 3 = console.
// Offsets: e_lfanew at 0x3C points to "PE\0\0"; the COFF header (20 bytes)
// follows; Subsystem sits 68 bytes into the optional header for both PE32
// and PE32+.
function setWindowsGuiSubsystem(file) {
  const PeHeaderPointerOffset = 0x3c;
  const PeSignatureLength = 4;
  const CoffHeaderLength = 20;
  const SubsystemOffset = 68;
  const GuiSubsystem = 2;

  const handle = openSync(file, 'r+');
  try {
    const pointer = Buffer.alloc(4);
    readSync(handle, pointer, 0, 4, PeHeaderPointerOffset);
    const peHeader = pointer.readUInt32LE(0);
    const signature = Buffer.alloc(PeSignatureLength);
    readSync(handle, signature, 0, PeSignatureLength, peHeader);
    if (signature.toString('latin1') !== 'PE\0\0') throw new Error('Not a PE executable');
    const subsystem = Buffer.alloc(2);
    subsystem.writeUInt16LE(GuiSubsystem, 0);
    writeSync(
      handle,
      subsystem,
      0,
      2,
      peHeader + PeSignatureLength + CoffHeaderLength + SubsystemOffset,
    );
  } finally {
    closeSync(handle);
  }
}
