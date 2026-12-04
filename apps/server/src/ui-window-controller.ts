/**
 * "Open the window" from the tray, a second start, or the first start.
 *
 * If a UI page is connected to the event stream, a window already exists and
 * is brought to the front (through the tray helper, which may take the
 * foreground on Windows). Otherwise a new app-mode window is launched.
 */
import { existsSync } from 'node:fs';
import { Application, SessionTokenFragmentParameter } from '@xtour/core';
import { launchDetached, planUiWindowLaunch, type PlatformKind } from '@xtour/platform';
import type { Logger } from './logging';
import type { EventHub } from './http/event-hub';
import type { TrayIcon } from './tray/tray-icon';
import { LoopbackHost } from './server.constants';

export interface UiWindowControllerOptions {
  readonly platform: PlatformKind;
  readonly browserProfileDirectory: string;
  readonly sessionToken: string;
  readonly portOf: () => number;
  readonly events: EventHub;
  readonly tray: () => TrayIcon;
  readonly logger: Logger;
}

export class UiWindowController {
  constructor(private readonly options: UiWindowControllerOptions) {}

  openOrFocus(): void {
    if (this.options.events.connectedClients > 0) {
      this.options.tray().focusWindow(Application.displayName);
      return;
    }
    this.open();
  }

  private open(): void {
    const { platform, browserProfileDirectory, sessionToken, portOf, logger } = this.options;
    const url = `http://${LoopbackHost}:${portOf()}/#${SessionTokenFragmentParameter}=${sessionToken}`;
    const launch = planUiWindowLaunch({
      url,
      platform,
      browserProfileDirectory,
      env: process.env,
      fileExists: existsSync,
    });
    logger.info({ command: launch.command, appMode: launch.appMode }, 'opening the UI window');
    try {
      launchDetached(launch);
    } catch (error) {
      logger.error({ error }, 'could not open the UI window');
    }
  }
}
