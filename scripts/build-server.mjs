// Bundles the server into one CommonJS file and lays out everything it ships
// with next to it (see AssetLayout in apps/server/src/assets.ts):
//
//   dist/server.cjs      the server
//   dist/web/            the built UI (run `npm run build -w @xtour/web` first)
//   dist/locales/        built-in translations
//   dist/tray/           the tray helper, when it has been built (Windows)
//   dist/ourairports/    the OurAirports snapshot (data/ourairports)
//   dist/areas/          country and region outlines (data/areas)
//   dist/world-tours/    the World VFR tours (data/world-tours)
//   dist/plugin/         the X-Plane plugin, when it has been built (npm run plugin:build)
//
// CommonJS because Node's single-executable feature runs a CommonJS main script.
import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

if (process.env.XTOUR_PERSONAL === '1') {
  throw new Error('XTOUR_PERSONAL is set: a bundled server never carries personal features.');
}
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await build({
  entryPoints: [path.join(root, 'apps', 'server', 'src', 'main.ts')],
  outfile: path.join(dist, 'server.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  sourcemap: 'linked',
  define: {
    XTOUR_BUNDLED: 'true',
    'import.meta.dirname': '__dirname',
  },
  logLevel: 'warning',
});

const webDist = path.join(root, 'apps', 'web', 'dist');
if (!existsSync(webDist)) throw new Error('Build the UI first: npm run build -w @xtour/web');
await cp(webDist, path.join(dist, 'web'), { recursive: true });
await cp(path.join(root, 'locales'), path.join(dist, 'locales'), { recursive: true });
await cp(path.join(root, 'data', 'ourairports'), path.join(dist, 'ourairports'), {
  recursive: true,
  filter: (source) => !source.endsWith('.md'),
});

await cp(path.join(root, 'data', 'areas'), path.join(dist, 'areas'), {
  recursive: true,
  filter: (source) => !source.endsWith('.md'),
});

await cp(path.join(root, 'data', 'world-tours'), path.join(dist, 'world-tours'), {
  recursive: true,
  filter: (source) => !source.endsWith('.md'),
});

const trayBuild = path.join(root, 'apps', 'server', 'build', 'tray');
if (existsSync(trayBuild)) {
  // Not the `.old` copy a rebuild leaves while the application runs.
  await cp(trayBuild, path.join(dist, 'tray'), {
    recursive: true,
    filter: (source) => !source.endsWith('.old'),
  });
}

// Only the files the installer copies: plugin.json and <platform>/XTourGenerator.xpl.
const pluginBuild = path.join(root, 'apps', 'xplane-plugin', 'build', 'XTourGenerator');
if (existsSync(path.join(pluginBuild, 'plugin.json'))) {
  await cp(pluginBuild, path.join(dist, 'plugin'), {
    recursive: true,
    filter: (source) => !/\.(pdb|lib|exp|ilk)$/i.test(source),
  });
}

console.log(`Server bundle written to ${dist}`);
