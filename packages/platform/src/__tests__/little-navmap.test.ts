import { describe, expect, it } from 'vitest';
import {
  PlatformKind,
  littleNavmapPlansFolder,
  littleNavmapPerformanceFile,
  littleNavmapSettingsFile,
  openFileLaunch,
} from '..';

const windows = {
  platform: PlatformKind.windows,
  homeDirectory: 'C:\\Users\\pilot',
  env: { APPDATA: 'C:\\Users\\pilot\\AppData\\Roaming' },
};
const linux = { platform: PlatformKind.linux, homeDirectory: '/home/pilot', env: {} };

describe('Little Navmap', () => {
  it('finds its settings file', () => {
    expect(littleNavmapSettingsFile(windows)).toBe(
      'C:\\Users\\pilot\\AppData\\Roaming\\ABarthel\\little_navmap.ini',
    );
    expect(littleNavmapSettingsFile(linux)).toBe('/home/pilot/.config/ABarthel/little_navmap.ini');
  });

  it('uses the plan folder Little Navmap last used', () => {
    const settings = [
      '[MainWindow]',
      'Fms11FileDialogDir=C:/X-Plane 12/Output/FMS Plans',
      'LnmPlnFileDialogDir=D:/Documents/Little Navmap Files/Flight Plans',
      '',
    ].join('\r\n');
    expect(littleNavmapPlansFolder(windows, settings)).toBe(
      'D:\\Documents\\Little Navmap Files\\Flight Plans',
    );
  });

  it('falls back to its default folder', () => {
    expect(littleNavmapPlansFolder(windows, undefined)).toBe(
      'C:\\Users\\pilot\\Documents\\Little Navmap Files\\Flight Plans',
    );
    expect(littleNavmapPlansFolder(linux, 'LnmPlnFileDialogDir=')).toBe(
      '/home/pilot/Documents/Little Navmap Files/Flight Plans',
    );
  });

  it('opens a plan with the default application', () => {
    expect(openFileLaunch(PlatformKind.windows, 'D:\\a.lnmpln')).toEqual({
      command: 'explorer.exe',
      args: ['D:\\a.lnmpln'],
      appMode: false,
    });
    expect(openFileLaunch(PlatformKind.linux, '/a.lnmpln').command).toBe('xdg-open');
  });
});

describe('littleNavmapPerformanceFile', () => {
  it('names the performance file Little Navmap has open', () => {
    const settings = [
      '[MainWindow]',
      'Filename=C:/elsewhere.lnmpln',
      '[AircraftPerformance]',
      'FilenamesRecent=C:/a.lnmperf, C:/b.lnmperf',
      'Filename=D:/Perf/Piper Archer.lnmperf',
      '[Route]',
    ].join('\r\n');
    expect(littleNavmapPerformanceFile(settings)).toBe('D:/Perf/Piper Archer.lnmperf');
    expect(littleNavmapPerformanceFile('[AircraftPerformance]\nFilename=')).toBeUndefined();
    expect(littleNavmapPerformanceFile(undefined)).toBeUndefined();
  });
});
