import { describe, expect, it } from 'vitest';
import {
  PlatformKind,
  UnsupportedPlatformError,
  detectPlatform,
  planUiWindowLaunch,
  resolveAppDirectories,
} from '..';

describe('detectPlatform', () => {
  it('maps Node platforms to platform kinds', () => {
    expect(detectPlatform('win32')).toBe(PlatformKind.windows);
    expect(detectPlatform('linux')).toBe(PlatformKind.linux);
    expect(detectPlatform('darwin')).toBe(PlatformKind.macos);
  });

  it('rejects platforms the application does not support', () => {
    expect(() => detectPlatform('aix')).toThrow(UnsupportedPlatformError);
  });
});

describe('resolveAppDirectories', () => {
  it('uses roaming settings and local data on Windows', () => {
    const directories = resolveAppDirectories({
      platform: PlatformKind.windows,
      homeDirectory: 'C:\\Users\\pilot',
      env: { APPDATA: 'C:\\Users\\pilot\\AppData\\Roaming', LOCALAPPDATA: 'D:\\Local' },
    });
    expect(directories.config).toBe('C:\\Users\\pilot\\AppData\\Roaming\\XTourGenerator');
    expect(directories.data).toBe('D:\\Local\\XTourGenerator');
    expect(directories.locales).toBe('D:\\Local\\XTourGenerator\\locales');
  });

  it('follows the XDG fallbacks on Linux', () => {
    const directories = resolveAppDirectories({
      platform: PlatformKind.linux,
      homeDirectory: '/home/pilot',
      env: {},
    });
    expect(directories.config).toBe('/home/pilot/.config/xtour-generator');
    expect(directories.logs).toBe('/home/pilot/.local/share/xtour-generator/logs');
  });

  it('keeps everything in Application Support on macOS', () => {
    const directories = resolveAppDirectories({
      platform: PlatformKind.macos,
      homeDirectory: '/Users/pilot',
      env: {},
    });
    expect(directories.config).toBe(directories.data);
  });
});

describe('planUiWindowLaunch', () => {
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const request = {
    url: 'http://127.0.0.1:47615/',
    platform: PlatformKind.windows,
    browserProfileDirectory: 'D:\\Local\\XTourGenerator\\browser-profile',
    env: { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramFiles: 'C:\\Program Files' },
  };

  it('prefers Google Chrome over Edge when both are installed', () => {
    const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const launch = planUiWindowLaunch({
      ...request,
      fileExists: (file) => file === chrome || file === edge,
    });
    expect(launch.command).toBe(chrome);
  });

  it('opens Edge in app mode with its own profile when Chrome is missing', () => {
    const launch = planUiWindowLaunch({ ...request, fileExists: (file) => file === edge });
    expect(launch.command).toBe(edge);
    expect(launch.appMode).toBe(true);
    expect(launch.args).toContain('--app=http://127.0.0.1:47615/');
    expect(launch.args).toContain(`--user-data-dir=${request.browserProfileDirectory}`);
  });

  it('falls back to the default browser without a Chromium browser', () => {
    const launch = planUiWindowLaunch({ ...request, fileExists: () => false });
    expect(launch).toEqual({
      command: 'explorer.exe',
      args: ['http://127.0.0.1:47615/'],
      appMode: false,
    });
  });

  it('searches PATH for Chromium browsers on Linux', () => {
    const launch = planUiWindowLaunch({
      ...request,
      platform: PlatformKind.linux,
      env: { PATH: '/usr/local/bin:/usr/bin' },
      fileExists: (file) => file === '/usr/bin/chromium',
    });
    expect(launch.command).toBe('/usr/bin/chromium');
  });
});
