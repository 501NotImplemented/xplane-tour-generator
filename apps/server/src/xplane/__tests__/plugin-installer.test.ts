// Installs from a fake bundle into a fake X-Plane folder.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { PlatformKind } from '@xtour/platform';
import { pluginPaths } from '@xtour/xplane';
import { PluginInstallErrorCode, PluginInstaller } from '../plugin-installer';

const logger = pino({ level: 'silent' });
const platform = PlatformKind.windows;
let root: string;
let bundle: string;
let xplane: string;

async function writeBundle(version: string): Promise<void> {
  await mkdir(path.join(bundle, 'win_x64'), { recursive: true });
  await writeFile(path.join(bundle, 'win_x64', 'XTourGenerator.xpl'), `binary ${version}`);
  await writeFile(path.join(bundle, 'plugin.json'), JSON.stringify({ version, protocol: 2 }));
}

const installer = (xplaneRoot: string | null = xplane) =>
  new PluginInstaller({ bundleFolder: bundle, xplaneRoot: () => xplaneRoot, platform, logger });

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'xtour-installer-'));
  bundle = path.join(root, 'bundle');
  xplane = path.join(root, 'X-Plane 12');
  await mkdir(path.join(xplane, 'Resources', 'plugins'), { recursive: true });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('PluginInstaller', () => {
  it('installs the binary and plugin.json, leaving no temporary files', async () => {
    await writeBundle('0.2.0');
    expect(await installer().state(false)).toEqual({
      installedVersion: null,
      bundledVersion: '0.2.0',
      updateAvailable: false,
    });

    expect(await installer().install(false)).toEqual({ version: '0.2.0', protocol: 2 });
    const target = pluginPaths(xplane, platform);
    expect(await readFile(target.binary, 'utf8')).toBe('binary 0.2.0');
    expect(await readdir(path.dirname(target.binary))).toEqual(['XTourGenerator.xpl']);
    expect(await installer().state(true)).toEqual({
      installedVersion: '0.2.0',
      bundledVersion: '0.2.0',
      updateAvailable: false,
    });
  });

  it('offers an update over an older or unknown plugin, and replaces it', async () => {
    await writeBundle('0.1.0');
    await installer().install(false);
    await writeBundle('0.2.0');
    expect((await installer().state(true)).updateAvailable).toBe(true);

    await rm(pluginPaths(xplane, platform).manifestFile);
    expect(await installer().state(true)).toMatchObject({
      installedVersion: null,
      updateAvailable: true,
    });

    await installer().install(false);
    expect(await readFile(pluginPaths(xplane, platform).binary, 'utf8')).toBe('binary 0.2.0');
    expect((await installer().state(true)).updateAvailable).toBe(false);
  });

  it('refuses while X-Plane runs, without X-Plane, and without a bundle', async () => {
    await expect(installer().install(false)).rejects.toMatchObject({
      code: PluginInstallErrorCode.noBundle,
    });
    await writeBundle('0.2.0');
    await expect(installer().install(true)).rejects.toMatchObject({
      code: PluginInstallErrorCode.xplaneRunning,
    });
    await expect(installer(null).install(false)).rejects.toMatchObject({
      code: PluginInstallErrorCode.noXPlane,
    });
    expect(await readdir(path.join(xplane, 'Resources', 'plugins'))).toEqual([]);
  });

  it('ignores a bundle whose plugin.json is not valid', async () => {
    await writeBundle('0.2.0');
    await writeFile(path.join(bundle, 'plugin.json'), '{"version":"latest"}');
    expect((await installer().state(false)).bundledVersion).toBeNull();
  });
});
