// Drives the link server over a real TCP socket, the way the plugin does.
import { afterEach, describe, expect, it } from 'vitest';
import net from 'node:net';
import { createInterface } from 'node:readline';
import pino from 'pino';
import { PluginMessageType, PluginProtocolVersion, type TelemetryMessage } from '@xtour/xplane';
import { PluginLinkServer } from '../plugin-link-server';

const logger = pino({ level: 'silent' });
const token = 'link-token';

const hello = (overrides: Record<string, unknown> = {}) => ({
  type: 'hello',
  protocol: PluginProtocolVersion,
  token,
  pluginVersion: '0.1.0',
  xplaneVersion: 120404,
  xplmVersion: 430,
  ...overrides,
});

const telemetry: TelemetryMessage = {
  type: 'telemetry',
  simTimeSeconds: 12.5,
  latitude: 50.4,
  longitude: 30.45,
  elevationMeters: 180,
  groundSpeedMetersPerSecond: 0,
  trueHeadingDegrees: 90,
  verticalSpeedFeetPerMinute: 0,
  onGroundAny: 1,
  onGroundAll: 1,
  paused: 0,
  simSpeed: 1,
  inReplay: 0,
};

let server: PluginLinkServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start() {
  const received: TelemetryMessage[] = [];
  let changes = 0;
  server = new PluginLinkServer(
    token,
    {
      onConnectionChanged: () => {
        changes += 1;
      },
      onTelemetry: (sample) => received.push(sample),
      onSimEvent: () => undefined,
    },
    logger,
  );
  const port = await server.listen(0);
  return { port, received, changes: () => changes };
}

/** A minimal stand-in for the plugin: connect, send lines, read lines. */
async function connect(port: number) {
  const socket = net.connect(port, '127.0.0.1');
  await new Promise((resolve) => socket.once('connect', resolve));
  const lines = createInterface({ input: socket })[Symbol.asyncIterator]();
  return {
    send: (message: unknown) => socket.write(`${JSON.stringify(message)}\n`),
    next: async () => JSON.parse((await lines.next()).value as string) as Record<string, unknown>,
    close: () => socket.destroy(),
    /** What a crashing X-Plane does: the OS resets the connection (RST). */
    reset: () => socket.resetAndDestroy(),
  };
}

describe('PluginLinkServer', () => {
  it('welcomes a plugin with the right token and receives its telemetry', async () => {
    const { port, received } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    expect(await plugin.next()).toEqual({
      type: PluginMessageType.welcome,
      protocol: PluginProtocolVersion,
    });
    expect(server?.connectedPlugin?.xplaneVersion).toBe(120404);

    plugin.send(telemetry);
    await expect.poll(() => received.length).toBe(1);
    expect(received[0]?.latitude).toBe(50.4);
    plugin.close();
  });

  it('rejects a wrong token with a reason', async () => {
    const { port } = await start();
    const plugin = await connect(port);
    plugin.send(hello({ token: 'stolen' }));
    expect(await plugin.next()).toMatchObject({ type: PluginMessageType.rejected });
    expect(server?.connectedPlugin).toBeUndefined();
  });

  it('rejects another protocol version', async () => {
    const { port } = await start();
    const plugin = await connect(port);
    plugin.send(hello({ protocol: PluginProtocolVersion + 1 }));
    const reply = await plugin.next();
    expect(reply.type).toBe(PluginMessageType.rejected);
    expect(String(reply.reason)).toContain('Update the plugin');
  });

  it('forgets the plugin when it disconnects', async () => {
    const { port, changes } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    plugin.close();
    await expect.poll(() => server?.connectedPlugin).toBeUndefined();
    expect(changes()).toBe(2);
  });

  it('survives a connection reset by a crashing simulator', async () => {
    const { port, received } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    plugin.send(telemetry);
    await expect.poll(() => received.length).toBe(1);
    plugin.reset();
    await expect.poll(() => server?.connectedPlugin).toBeUndefined();

    const restarted = await connect(port);
    restarted.send(hello());
    expect(await restarted.next()).toMatchObject({ type: PluginMessageType.welcome });
    restarted.close();
  });
});
