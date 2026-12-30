import { describe, expect, it } from 'vitest';
import { PlatformKind, openLinkLaunch } from '..';

describe('openLinkLaunch', () => {
  const url = 'https://fpl.ivao.aero/flight-plans/create?flightPlan=eyJ9%3D%3D';

  it('hands the address to the default browser, without a profile of our own', () => {
    expect(openLinkLaunch(PlatformKind.windows, url)).toEqual({
      command: 'rundll32.exe',
      args: ['url.dll,FileProtocolHandler', url],
      appMode: false,
    });
    expect(openLinkLaunch(PlatformKind.linux, url).command).toBe('xdg-open');
    expect(openLinkLaunch(PlatformKind.macos, url).command).toBe('open');
  });
});
