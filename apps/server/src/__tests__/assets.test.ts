import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:sea', () => ({
  default: { isSea: () => true, getAsset: () => '[]' },
}));

const { AssetLayout, resolveAssetPaths } = await import('../assets');

describe('resolveAssetPaths in the single executable', () => {
  let dataDirectory = '';
  afterEach(async () => {
    await rm(dataDirectory, { recursive: true, force: true });
  });

  it('takes the tray helper from beside the executable, not from the extracted assets', async () => {
    dataDirectory = await mkdtemp(path.join(os.tmpdir(), 'xtour-assets-'));
    const paths = await resolveAssetPaths(dataDirectory);
    expect(paths.trayHelper).toBe(
      path.join(path.dirname(process.execPath), AssetLayout.trayHelperBeside),
    );
    expect(paths.webRoot.startsWith(path.join(dataDirectory, AssetLayout.extractedRoot))).toBe(
      true,
    );
  });
});
