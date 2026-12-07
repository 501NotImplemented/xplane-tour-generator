/**
 * The server end of the plugin link (plan, section 11).
 *
 * A TCP listener on 127.0.0.1 accepts the companion plugin. The protocol is
 * newline-delimited JSON (see `@xtour/xplane`, plugin-protocol.constants.ts):
 *
 * 1. The plugin sends `hello` with the protocol version and the link token
 *    from its connection.json. A wrong token or version gets `rejected` with a
 *    reason, and the connection closes. No hello within a few seconds: closed.
 * 2. Accepted: `welcome`; from then on the plugin streams `telemetry`,
 *    `sim-event` and `aircraft` messages, each validated with Zod.
 * 3. The server may send `command`s (protocol 2+); the plugin answers each
 *    with a `command-result` of the same id. `command()` returns a promise
 *    that fails when the plugin is not connected, disconnects, reports an
 *    error, or does not answer in time.
 *
 * One plugin at a time: a new accepted connection replaces the old one, which
 * is what happens when X-Plane restarts. Business logic (recorder, validation)
 * is not here: messages are handed to the `onTelemetry` / `onSimEvent`
 * listeners, the seam where the recorder attaches in M7.
 */
import net from 'node:net';
import { createInterface } from 'node:readline';
import { timingSafeEqual } from 'node:crypto';
import {
  HelloMessageSchema,
  MaxPluginMessageBytes,
  PluginCommandTimeoutMs,
  PluginHelloTimeoutMs,
  PluginMessageType,
  PluginProtocolVersion,
  PluginToServerMessageSchema,
  commandProblem,
  type AircraftMessage,
  type CommandMessage,
  type CommandResultMessage,
  type CompanionMessage,
  type HelloMessage,
  type PluginCommand,
  type RejectedMessage,
  type SimEventMessage,
  type TelemetryMessage,
  type WelcomeMessage,
} from '@xtour/xplane';
import type { Logger } from '../logging';
import { LoopbackHost } from '../server.constants';

const LineFeed = 0x0a;
const LoggedLineExcerptLength = 200;

export interface PluginLinkListeners {
  readonly onConnectionChanged: () => void;
  readonly onTelemetry: (sample: TelemetryMessage) => void;
  readonly onSimEvent: (event: SimEventMessage) => void;
  readonly onAircraft?: (aircraft: AircraftMessage) => void;
  /** The companion window asks for its text; absent: the request is ignored. */
  readonly onCompanionRequest?: () => Promise<Omit<CompanionMessage, 'type'>>;
  /** A plugin was refused; `reason` is what it was told. */
  readonly onRefused?: (reason: string, pluginVersion: string | undefined) => void;
}

export const PluginCommandErrorCode = {
  notConnected: 'not-connected',
  invalid: 'invalid',
  timeout: 'timeout',
  disconnected: 'disconnected',
  failed: 'failed',
} as const;
export type PluginCommandErrorCode =
  (typeof PluginCommandErrorCode)[keyof typeof PluginCommandErrorCode];

export class PluginCommandError extends Error {
  constructor(
    readonly code: PluginCommandErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PluginCommandError';
  }
}

interface PendingCommand {
  readonly socket: net.Socket;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: PluginCommandError) => void;
  readonly timer: NodeJS.Timeout;
}

export interface ConnectedPlugin {
  readonly hello: HelloMessage;
  readonly socket: net.Socket;
}

export class PluginLinkServer {
  private readonly server: net.Server;
  private current: ConnectedPlugin | undefined;
  private nextCommandId = 1;
  private readonly pending = new Map<number, PendingCommand>();

  constructor(
    private readonly token: string,
    private readonly listeners: PluginLinkListeners,
    private readonly logger: Logger,
  ) {
    this.server = net.createServer((socket) => this.accept(socket));
  }

  get connectedPlugin(): HelloMessage | undefined {
    return this.current?.hello;
  }

  async listen(port: number): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, LoopbackHost, () => {
        this.server.off('error', reject);
        resolve();
      });
    });
    const address = this.server.address();
    if (address === null || typeof address === 'string') throw new Error('no TCP address');
    return address.port;
  }

  /** Sends a command to the connected plugin; resolves with its result. */
  command(command: PluginCommand, timeoutMs: number = PluginCommandTimeoutMs): Promise<unknown> {
    const problem = commandProblem(command);
    if (problem !== undefined) {
      return Promise.reject(new PluginCommandError(PluginCommandErrorCode.invalid, problem));
    }
    const current = this.current;
    if (current === undefined) {
      return Promise.reject(
        new PluginCommandError(PluginCommandErrorCode.notConnected, 'X-Plane is not connected.'),
      );
    }
    const id = this.nextCommandId++;
    const message: CommandMessage = { ...command, type: PluginMessageType.command, id };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new PluginCommandError(PluginCommandErrorCode.timeout, 'X-Plane did not answer in time.'),
        );
      }, timeoutMs);
      this.pending.set(id, { socket: current.socket, resolve, reject, timer });
      current.socket.write(`${JSON.stringify(message)}\n`);
    });
  }

  async close(): Promise<void> {
    this.current?.socket.destroy();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private accept(socket: net.Socket): void {
    socket.setNoDelay(true);
    let hello: HelloMessage | undefined;
    const helloTimer = setTimeout(() => {
      this.logger.warn('plugin connection without hello; closing');
      socket.destroy();
    }, PluginHelloTimeoutMs);

    const lines = createInterface({ input: socket, crlfDelay: Infinity });
    let pendingBytes = 0;
    socket.on('data', (chunk: Buffer) => {
      // readline has no line-length limit; guard against a runaway sender.
      pendingBytes = chunk.includes(LineFeed) ? 0 : pendingBytes + chunk.length;
      if (pendingBytes > MaxPluginMessageBytes) {
        this.logger.warn('oversized message from the plugin; closing');
        socket.destroy();
      }
    });

    lines.on('line', (line) => {
      const json = parseJson(line);
      if (hello === undefined) {
        clearTimeout(helloTimer);
        hello = this.authenticate(socket, json);
        return;
      }
      const message = PluginToServerMessageSchema.safeParse(json);
      if (!message.success) {
        this.logger.warn(
          { line: line.slice(0, LoggedLineExcerptLength) },
          'invalid message from the plugin',
        );
        return;
      }
      switch (message.data.type) {
        case PluginMessageType.telemetry:
          this.listeners.onTelemetry(message.data);
          break;
        case PluginMessageType.simEvent:
          this.listeners.onSimEvent(message.data);
          break;
        case PluginMessageType.aircraft:
          this.listeners.onAircraft?.(message.data);
          break;
        case PluginMessageType.commandResult:
          this.settle(socket, message.data);
          break;
        case PluginMessageType.companionRequest:
          void this.answerCompanion(socket);
          break;
      }
    });

    socket.on('error', (error) =>
      this.logger.info({ error: error.message }, 'plugin socket error'),
    );
    // readline re-emits its input's errors on the interface. A crashing
    // X-Plane resets the connection (ECONNRESET); unhandled there, it would
    // end the whole application. The socket handler above already logs it.
    lines.on('error', () => undefined);
    socket.on('close', () => {
      clearTimeout(helloTimer);
      this.failPending(socket);
      if (this.current?.socket === socket) {
        this.current = undefined;
        this.logger.info('plugin disconnected');
        this.listeners.onConnectionChanged();
      }
    });
  }

  private authenticate(socket: net.Socket, json: unknown): HelloMessage | undefined {
    const parsed = HelloMessageSchema.safeParse(json);
    if (!parsed.success)
      return this.reject(socket, 'the first message must be a valid hello', undefined);
    const hello = parsed.data;
    if (hello.protocol !== PluginProtocolVersion) {
      return this.reject(
        socket,
        `protocol ${hello.protocol} is not supported; the application speaks ${PluginProtocolVersion}. Update the plugin.`,
        hello.pluginVersion,
      );
    }
    if (!tokensEqual(hello.token, this.token)) {
      return this.reject(
        socket,
        'wrong link token; restart the application to rewrite connection.json',
        hello.pluginVersion,
      );
    }

    this.current?.socket.destroy();
    this.current = { hello, socket };
    const welcome: WelcomeMessage = {
      type: PluginMessageType.welcome,
      protocol: PluginProtocolVersion,
    };
    socket.write(`${JSON.stringify(welcome)}\n`);
    this.logger.info(
      {
        pluginVersion: hello.pluginVersion,
        xplaneVersion: hello.xplaneVersion,
        xplm: hello.xplmVersion,
      },
      'plugin connected',
    );
    this.listeners.onConnectionChanged();
    return hello;
  }

  private reject(socket: net.Socket, reason: string, pluginVersion: string | undefined): undefined {
    const rejected: RejectedMessage = { type: PluginMessageType.rejected, reason };
    this.logger.warn({ reason, pluginVersion }, 'plugin refused');
    socket.end(`${JSON.stringify(rejected)}\n`);
    this.listeners.onRefused?.(reason, pluginVersion);
    return undefined;
  }

  /** Sends the companion window's text to the plugin that asked, if it is still there. */
  private async answerCompanion(socket: net.Socket): Promise<void> {
    if (this.listeners.onCompanionRequest === undefined) return;
    try {
      const view = await this.listeners.onCompanionRequest();
      if (this.current?.socket !== socket || socket.destroyed) return;
      const message: CompanionMessage = { type: PluginMessageType.companion, ...view };
      socket.write(`${JSON.stringify(message)}
`);
    } catch (error) {
      this.logger.warn({ err: error }, 'companion text for the plugin failed');
    }
  }

  private settle(socket: net.Socket, result: CommandResultMessage): void {
    const pending = this.pending.get(result.id);
    if (pending === undefined || pending.socket !== socket) {
      this.logger.warn({ id: result.id }, 'result of an unknown command from the plugin');
      return;
    }
    this.pending.delete(result.id);
    clearTimeout(pending.timer);
    if (result.ok) pending.resolve(result.result);
    else {
      pending.reject(
        new PluginCommandError(PluginCommandErrorCode.failed, result.error ?? 'the command failed'),
      );
    }
  }

  private failPending(socket: net.Socket): void {
    for (const [id, pending] of this.pending) {
      if (pending.socket !== socket) continue;
      this.pending.delete(id);
      clearTimeout(pending.timer);
      pending.reject(
        new PluginCommandError(PluginCommandErrorCode.disconnected, 'X-Plane disconnected.'),
      );
    }
  }
}

function parseJson(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

function tokensEqual(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
