// Renders the application icon (assets/icon/*.svg) into the Windows icon
// apps/server/tray-helper/app.ico, used by the tray and the executables.
//
// The sizes up to 32 px come from xtour-small.svg (no aircraft, heavier
// lines), the rest from xtour.svg. Chrome draws the PNGs (the browser the UI
// already uses), so no image library is needed. The .ico is kept in git: run
// this only after changing the SVGs.
//
//   node scripts/build-icon.mjs [path to chrome.exe]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sources = path.join(root, 'assets', 'icon');
const output = path.join(root, 'apps', 'server', 'tray-helper', 'app.ico');

const Sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const SmallUpTo = 32;

const chrome =
  process.argv[2] ??
  [
    path.join(
      process.env.ProgramFiles ?? 'C:\\Program Files',
      'Google',
      'Chrome',
      'Application',
      'chrome.exe',
    ),
    path.join(
      process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)',
      'Microsoft',
      'Edge',
      'Application',
      'msedge.exe',
    ),
  ].find((candidate) => existsSync(candidate));
if (chrome === undefined) throw new Error('Chrome or Edge not found: pass its path.');

const work = mkdtempSync(path.join(os.tmpdir(), 'xtour-icon-'));

function render(size) {
  const svg = readFileSync(
    path.join(sources, size <= SmallUpTo ? 'xtour-small.svg' : 'xtour.svg'),
    'utf8',
  );
  const page = path.join(work, `icon-${size}.html`);
  writeFileSync(
    page,
    `<!doctype html><html><body style="margin:0;background:transparent">` +
      `<img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">` +
      `</body></html>`,
  );
  const png = path.join(work, `icon-${size}.png`);
  execFileSync(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--default-background-color=00000000',
      `--user-data-dir=${path.join(work, 'profile')}`,
      `--window-size=${size},${size}`,
      `--screenshot=${png}`,
      page,
    ],
    { stdio: 'ignore' },
  );
  return readFileSync(png);
}

/** An .ico of PNG images (Windows Vista and later read them). */
function ico(images) {
  const HeaderBytes = 6;
  const EntryBytes = 16;
  const header = Buffer.alloc(HeaderBytes);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  let offset = HeaderBytes + EntryBytes * images.length;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(EntryBytes);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // 0 means 256
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // no palette
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

try {
  const images = Sizes.map((size) => ({ size, png: render(size) }));
  for (const { size, png } of images) {
    // A PNG's width and height are at bytes 16 and 20.
    if (png.readUInt32BE(16) !== size || png.readUInt32BE(20) !== size) {
      throw new Error(
        `The ${size} px image came out ${png.readUInt32BE(16)}×${png.readUInt32BE(20)}.`,
      );
    }
  }
  writeFileSync(output, ico(images));
  console.log(`Icon written to ${path.relative(root, output)} (${Sizes.join(', ')} px)`);
} finally {
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // Chrome's helpers may still hold the profile; the folder is temporary anyway.
    console.warn(`Could not remove ${work}.`);
  }
}
