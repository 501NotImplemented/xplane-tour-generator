/**
 * The tray icon: the application's permanent presence while no window is open
 * (plan, section 2). Its menu has Open, Recording on/off, and Quit.
 *
 * Node has no tray API, so on Windows the icon belongs to a tiny native
 * helper (`tray-helper/TrayHelper.cs`, compiled with the C# compiler that
 * ships with Windows). The server starts it as a child process and talks to
 * it over standard input and output, one tab-separated command per line:
 *
 *     server → helper   labels <open> <recording> <quit> <tooltip>
 *                       recording on|off
 *                       focus <window title>
 *                       exit
 *     helper → server   ready | open | recording on|off | quit
 *
 * The helper exits when its standard input closes, so it never outlives the
 * server, even after a crash. Other platforms use `NoTrayIcon` until their
 * packages arrive after the MVP.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Logger } from '../logging';

export interface TrayLabels {
  readonly open: string;
  readonly recording: string;
  readonly quit: string;
  readonly tooltip: string;
}

export interface TrayEvents {
  readonly onOpen: () => void;
  readonly onRecordingToggled: (enabled: boolean) => void;
  readonly onQuit: () => void;
}

export interface TrayIcon {
  setLabels(labels: TrayLabels): void;
  setRecording(enabled: boolean): void;
  /** Brings the window with this exact title to the foreground. */
  focusWindow(title: string): void;
  stop(): void;
}

/** Line protocol shared with `TrayHelper.cs`; keep both in step. */
export const TrayProtocol = {
  separator: '\t',
  labels: 'labels',
  recording: 'recording',
  focus: 'focus',
  exit: 'exit',
  ready: 'ready',
  open: 'open',
  quit: 'quit',
  on: 'on',
  off: 'off',
} as const;

export class HelperProcessTrayIcon implements TrayIcon {
  private readonly helper: ChildProcess;

  constructor(helperPath: string, events: TrayEvents, logger: Logger) {
    this.helper = spawn(helperPath, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    this.helper.on('error', (error) => logger.error({ error }, 'tray helper failed to start'));
    this.helper.on('exit', (code) => logger.info({ code }, 'tray helper exited'));
    // A helper that has gone closes the pipe: the write fails here, not as an uncaught error.
    this.helper.stdin?.on('error', (error) => logger.warn({ error }, 'tray helper pipe closed'));

    if (this.helper.stdout === null) return;
    const lines = createInterface({ input: this.helper.stdout });
    lines.on('line', (line) => {
      const [command, argument] = line.trim().split(TrayProtocol.separator);
      switch (command) {
        case TrayProtocol.ready:
          logger.info('tray icon ready');
          break;
        case TrayProtocol.open:
          events.onOpen();
          break;
        case TrayProtocol.recording:
          events.onRecordingToggled(argument === TrayProtocol.on);
          break;
        case TrayProtocol.quit:
          events.onQuit();
          break;
        default:
          logger.warn({ line }, 'unknown message from the tray helper');
      }
    });
  }

  setLabels(labels: TrayLabels): void {
    this.send(TrayProtocol.labels, labels.open, labels.recording, labels.quit, labels.tooltip);
  }

  setRecording(enabled: boolean): void {
    this.send(TrayProtocol.recording, enabled ? TrayProtocol.on : TrayProtocol.off);
  }

  focusWindow(title: string): void {
    this.send(TrayProtocol.focus, title);
  }

  stop(): void {
    this.send(TrayProtocol.exit);
    this.helper.stdin?.end();
  }

  private send(...fields: string[]): void {
    // After stop() (or the helper's exit) nothing more is sent: a write to an
    // ended pipe throws and would stop the application mid-shutdown.
    const input = this.helper.stdin;
    if (input === null || input.writableEnded || input.destroyed) return;
    const clean = fields.map((field) => field.replaceAll(/[\t\r\n]/g, ' '));
    input.write(`${clean.join(TrayProtocol.separator)}\n`, 'utf8');
  }
}

/** Used where no tray exists: development with `--no-tray`, Linux, macOS. */
export class NoTrayIcon implements TrayIcon {
  setLabels(): void {}
  setRecording(): void {}
  focusWindow(): void {}
  stop(): void {}
}
