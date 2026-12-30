/**
 * Opening the user interface window.
 *
 * The application has no window toolkit of its own: the UI is a web page
 * served by the local server and shown in Google Chrome (or, without it, Edge or
 * Chromium) started with `--app=<url>`, which gives a window without an address bar or
 * tabs (plan, section 2). A dedicated `--user-data-dir` keeps that window in
 * its own browser process, away from the user's normal browsing profile.
 *
 * When no Chromium browser is found, the page opens in the default browser:
 * the application still works, only without the app-style window.
 *
 * Planning the launch is pure (`planUiWindowLaunch`), so the browser search
 * order of every platform is tested anywhere; `launchDetached` performs it.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { PlatformKind } from './platform';

export interface UiWindowLaunch {
  readonly command: string;
  readonly args: readonly string[];
  /** True when the page opens in an app-mode window rather than a browser tab. */
  readonly appMode: boolean;
}

export interface UiWindowRequest {
  readonly url: string;
  readonly platform: PlatformKind;
  readonly browserProfileDirectory: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Injected so tests can describe which files exist. */
  readonly fileExists: (filePath: string) => boolean;
}

export function planUiWindowLaunch(request: UiWindowRequest): UiWindowLaunch {
  const browser = findAppModeBrowser(request);
  if (browser !== undefined) {
    return {
      command: browser,
      args: [
        `--app=${request.url}`,
        `--user-data-dir=${request.browserProfileDirectory}`,
        '--no-first-run',
        '--no-default-browser-check',
      ],
      appMode: true,
    };
  }
  return { ...defaultBrowserLaunch(request.platform, request.url), appMode: false };
}

/**
 * Starts the planned process without tying its lifetime to ours. `onError`
 * hears of a program that could not be started (unheard, it ends ours).
 */
export function launchDetached(launch: UiWindowLaunch, onError?: (error: Error) => void): void {
  const child = spawn(launch.command, [...launch.args], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  if (onError !== undefined) child.on('error', onError);
  child.unref();
}

/**
 * Chromium-based browsers that support `--app`, most preferred first. Google
 * Chrome comes first by the user's choice; Edge, which every Windows 11 has,
 * is the fallback.
 */
export function findAppModeBrowser(request: UiWindowRequest): string | undefined {
  return appModeBrowserCandidates(request.platform, request.env).find(request.fileExists);
}

function appModeBrowserCandidates(
  platform: PlatformKind,
  env: Readonly<Record<string, string | undefined>>,
): string[] {
  switch (platform) {
    case PlatformKind.windows: {
      const roots = [env['ProgramFiles(x86)'], env['ProgramFiles'], env['LOCALAPPDATA']].filter(
        (root): root is string => root !== undefined,
      );
      const relative = [
        ['Google', 'Chrome', 'Application', 'chrome.exe'],
        ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
      ];
      return relative.flatMap((parts) => roots.map((root) => path.win32.join(root, ...parts)));
    }
    case PlatformKind.linux: {
      const names = [
        'google-chrome',
        'google-chrome-stable',
        'chromium',
        'chromium-browser',
        'microsoft-edge',
      ];
      const directories = (env['PATH'] ?? '').split(path.posix.delimiter).filter(Boolean);
      return names.flatMap((name) =>
        directories.map((directory) => path.posix.join(directory, name)),
      );
    }
    case PlatformKind.macos:
      return [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
      ];
  }
}

function defaultBrowserLaunch(
  platform: PlatformKind,
  url: string,
): { command: string; args: string[] } {
  switch (platform) {
    // explorer.exe hands a URL to the default browser without a console window.
    case PlatformKind.windows:
      return { command: 'explorer.exe', args: [url] };
    case PlatformKind.linux:
      return { command: 'xdg-open', args: [url] };
    case PlatformKind.macos:
      return { command: 'open', args: [url] };
  }
}
