import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { PlatformKind } from '@xtour/platform';
import { installListPath, parseInstallList, pluginPaths } from '..';

describe('installListPath', () => {
  it('uses LOCALAPPDATA on Windows', () => {
    expect(
      installListPath({
        platform: PlatformKind.windows,
        homeDirectory: 'C:\\Users\\pilot',
        env: { LOCALAPPDATA: 'C:\\Users\\pilot\\AppData\\Local' },
      }),
    ).toBe('C:\\Users\\pilot\\AppData\\Local\\x-plane_install_12.txt');
  });

  it('uses ~/.x-plane on Linux', () => {
    expect(
      installListPath({ platform: PlatformKind.linux, homeDirectory: '/home/pilot', env: {} }),
    ).toBe('/home/pilot/.x-plane/x-plane_install_12.txt');
  });
});

describe('parseInstallList', () => {
  it('reads one folder per line and drops trailing separators and blanks', () => {
    const text =
      'C:\\Program Files (x86)/Steam/steamapps/common/X-Plane 12/\r\n\r\nD:\\X-Plane 12\\\n';
    expect(parseInstallList(text)).toEqual([
      'C:\\Program Files (x86)/Steam/steamapps/common/X-Plane 12',
      'D:\\X-Plane 12',
    ]);
  });
});

describe('pluginPaths', () => {
  it('follows the X-Plane 3.0+ plugin layout', () => {
    const paths = pluginPaths('X', PlatformKind.windows);
    expect(paths.binary).toBe(
      path.join('X', 'Resources', 'plugins', 'XTourGenerator', 'win_x64', 'XTourGenerator.xpl'),
    );
    expect(paths.connectionFile).toBe(
      path.join('X', 'Resources', 'plugins', 'XTourGenerator', 'connection.json'),
    );
  });
});
