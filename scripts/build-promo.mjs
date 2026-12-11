// Renders the shop-window pictures for GitHub and the release page
// (assets/promo/out/*.png): a photo from X-Plane behind, a headline and a
// few points on the left, the app in a frame on the right.
//
// The texts are in assets/promo/slides.json. The pictures are the pilot's:
//   assets/promo/photos/<slide id>.jpg  a photo from X-Plane (16:9)
//   assets/promo/app/<slide's "app">    a screenshot of the app
// A missing photo gives a plain dark sky; a missing screenshot an empty frame
// that names the file to add, so the layout can be judged before the photos
// exist. Chrome draws the pictures, as for the icon (build-icon.mjs).
//
//   node scripts/build-promo.mjs [slide id…]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const promo = path.join(root, 'assets', 'promo');
const output = path.join(promo, 'out');
const icon = path.join(root, 'assets', 'icon', 'xtour.svg');
const { size, slides } = JSON.parse(readFileSync(path.join(promo, 'slides.json'), 'utf8'));

const chrome = [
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
if (chrome === undefined) throw new Error('Chrome or Edge not found.');

const escape = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
const fileUrl = (file) => (existsSync(file) ? pathToFileURL(file).href : null);

function title(parts) {
  return parts
    .map((part) =>
      typeof part === 'string'
        ? escape(part)
        : `<span class="accent">${escape(part.accent)}</span>`,
    )
    .join(' ');
}

function page(slide) {
  const photo = fileUrl(path.join(promo, 'photos', `${slide.id}.jpg`));
  const appFile = slide.app === undefined ? null : path.join(promo, 'app', slide.app);
  const app = appFile === null ? null : fileUrl(appFile);
  const frame =
    appFile === null
      ? ''
      : app === null
        ? `<div class="frame empty">assets/promo/app/${escape(slide.app)}</div>`
        : `<div class="frame"><img src="${app}"></div>`;
  const wide = appFile === null;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: ${size.width}px; height: ${size.height}px; overflow: hidden;
    font-family: 'Segoe UI', system-ui, sans-serif; color: #fff;
    background: ${photo ? `url("${photo}") center / cover` : 'linear-gradient(160deg, #24435f, #0d1a26 70%)'}; }
  .shade { position: absolute; inset: 0;
    background: linear-gradient(90deg, rgb(8 16 24 / 88%) 0%, rgb(8 16 24 / 60%) ${wide ? 55 : 42}%, rgb(8 16 24 / 0%) ${wide ? 85 : 70}%); }
  .brand { position: absolute; left: 72px; top: 56px; display: flex; align-items: center; gap: 14px;
    font-weight: 700; font-size: 26px; letter-spacing: 0.2px; }
  .brand img { width: 52px; height: 52px; }
  .text { position: absolute; left: 72px; top: ${wide ? 300 : 210}px; width: ${wide ? 900 : 640}px; }
  .kicker { color: #f06bb4; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; font-size: 20px; }
  h1 { margin-top: 14px; font-size: ${wide ? 76 : 62}px; line-height: 1.08; font-weight: 800; }
  .accent { color: #f06bb4; }
  .lead { margin-top: 26px; font-size: 26px; line-height: 1.4; color: #dbe4ea; max-width: 820px; }
  ul { list-style: none; padding: 0; margin-top: 44px; display: grid; gap: 20px; }
  li { border-left: 4px solid #f06bb4; padding: 4px 0 4px 18px; font-size: 25px; line-height: 1.3; color: #eef3f6; }
  .frame { position: absolute; right: 64px; top: 120px; width: 820px; height: 660px; border-radius: 18px;
    overflow: hidden; border: 10px solid #121d27; box-shadow: 0 30px 80px rgb(0 0 0 / 55%); background: #121d27; }
  .frame img { width: 100%; height: 100%; object-fit: cover; object-position: left top; }
  .frame.empty { display: grid; place-items: center; color: #8aa0b0; font-size: 20px;
    border-style: dashed; border-color: #8aa0b0; background: rgb(18 29 39 / 70%); }
  </style></head><body>
  <div class="shade"></div>
  <div class="brand"><img src="${pathToFileURL(icon).href}">X-Plane Tour Generator</div>
  <div class="text">
    <div class="kicker">${escape(slide.kicker)}</div>
    <h1>${title(slide.title)}</h1>
    ${slide.lead ? `<p class="lead">${escape(slide.lead)}</p>` : ''}
    ${slide.points.length ? `<ul>${slide.points.map((p) => `<li>${escape(p)}</li>`).join('')}</ul>` : ''}
  </div>
  ${frame}
  </body></html>`;
}

const wanted = process.argv.slice(2);
const work = mkdtempSync(path.join(os.tmpdir(), 'xtour-promo-'));
mkdirSync(output, { recursive: true });
try {
  for (const slide of slides.filter((s) => wanted.length === 0 || wanted.includes(s.id))) {
    const html = path.join(work, `${slide.id}.html`);
    writeFileSync(html, page(slide));
    const png = path.join(output, `${slide.id}.png`);
    execFileSync(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        '--hide-scrollbars',
        '--allow-file-access-from-files',
        '--force-device-scale-factor=1',
        `--user-data-dir=${path.join(work, 'profile')}`,
        `--window-size=${size.width},${size.height}`,
        `--screenshot=${png}`,
        pathToFileURL(html).href,
      ],
      { stdio: 'ignore' },
    );
    console.log(`${path.relative(root, png)}`);
  }
} finally {
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    console.warn(`Could not remove ${work}.`);
  }
}
