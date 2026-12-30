/**
 * Opening a web page in the user's own browser.
 *
 * The UI window runs in a browser profile of its own (`ui-window.ts`), where
 * the user is signed in nowhere. A link to another site followed there would
 * ask for every sign-in again, so such links are opened from here instead.
 */
import { PlatformKind } from './platform';
import { launchDetached, type UiWindowLaunch } from './ui-window';

export function openLinkLaunch(platform: PlatformKind, url: string): UiWindowLaunch {
  switch (platform) {
    // Not explorer.exe: it does not pass on a long address with parameters
    // (IVAO's flight plan link), seen on Windows 11.
    case PlatformKind.windows:
      return {
        command: 'rundll32.exe',
        args: ['url.dll,FileProtocolHandler', url],
        appMode: false,
      };
    case PlatformKind.linux:
      return { command: 'xdg-open', args: [url], appMode: false };
    case PlatformKind.macos:
      return { command: 'open', args: [url], appMode: false };
  }
}

/** Opens a web page in the default browser; `onError` when it cannot be started. */
export function openLink(
  platform: PlatformKind,
  url: string,
  onError: (error: Error) => void,
): void {
  launchDetached(openLinkLaunch(platform, url), onError);
}
