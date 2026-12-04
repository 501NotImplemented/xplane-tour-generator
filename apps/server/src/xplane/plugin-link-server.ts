/**
 * The server end of the plugin link (plan, section 11).
 *
 * A TCP listener on 127.0.0.1 accepts the companion plugin. The protocol is
 * newline-delimited JSON (see `@xtour/xplane`, plugin-protocol.constants.ts):
 *
 * 1. The plugin sends `hello` with the protocol version and the link token
 *    from its connection.json. A wrong token or version gets `rejected` with a
 *    reason, and the connection closes. No hello within a few seconds: closed.
 * 2. Accepted: `welcome`; from then on the plugin streams `telemetry` and
 *    `sim-event` messages, each validated with Zod.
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
  PluginHelloTimeoutMs,
  PluginMessageType,
  PluginProtocolVersion,
  PluginToServerMessageSchema,
  type HelloMessage,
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
}

export interface ConnectedPlugin {
  readonly hello: HelloMessage;
  readonly socket: net.Socket;
}

export class PluginLinkServer {
  private readonly server: net.Server;
  private current: ConnectedPlugin | undefined;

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
      if (message.data.type === PluginMessageType.telemetry) {
        this.listeners.onTelemetry(message.data);
      } else {
        this.listeners.onSimEvent(message.data);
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
      if (this.current?.socket === socket) {
        this.current = undefined;
        this.logger.info('plugin disconnected');
        this.listeners.onConnectionChanged();
      }
    });
  }

  private authenticate(socket: net.Socket, json: unknown): HelloMessage | undefined {
    const parsed = HelloMessageSchema.safeParse(json);
    if (!parsed.success) return this.reject(socket, 'the first message must be a valid hello');
    const hello = parsed.data;
    if (hello.protocol !== PluginProtocolVersion) {
      return this.reject(
        socket,
        `protocol ${hello.protocol} is not supported; the application speaks ${PluginProtocolVersion}. Update the plugin.`,
      );
    }
    if (!tokensEqual(hello.token, this.token)) {
      return this.reject(
        socket,
        'wrong link token; restart the application to rewrite connection.json',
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

  private reject(socket: net.Socket, reason: string): undefined {
    const rejected: RejectedMessage = { type: PluginMessageType.rejected, reason };
    this.logger.warn({ reason }, 'plugin refused');
    socket.end(`${JSON.stringify(rejected)}\n`);
    return undefined;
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
