// Drives the link server over a real TCP socket, the way the plugin does.
import { afterEach, describe, expect, it } from 'vitest';
import net from 'node:net';
import { createInterface } from 'node:readline';
import pino from 'pino';
import {
  PluginCommandKind,
  PluginMessageType,
  PluginProtocolVersion,
  type AircraftMessage,
  type TelemetryMessage,
} from '@xtour/xplane';
import { PluginCommandErrorCode, PluginLinkServer } from '../plugin-link-server';

const logger = pino({ level: 'silent' });
const token = 'link-token';

const hello = (overrides: Record<string, unknown> = {}) => ({
  type: 'hello',
  protocol: PluginProtocolVersion,
  token,
  pluginVersion: '0.1.0',
  xplaneVersion: 12441,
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
  indicatedAirspeedKnots: 0,
  heightAglMeters: 1.2,
  zuluTimeSeconds: 43200,
  localDateDays: 160,
  simSpeedActual: 1,
  groundSpeedMultiplier: 1,
  totalWeightKg: 1050,
};

const aircraft: AircraftMessage = {
  type: 'aircraft',
  icao: 'C172',
  tailNumber: 'N172SP',
  relativePath: 'Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf',
  maxWeightKg: 1111,
};

let server: PluginLinkServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

async function start() {
  const received: TelemetryMessage[] = [];
  const aircraftSeen: AircraftMessage[] = [];
  const refusals: string[] = [];
  let changes = 0;
  server = new PluginLinkServer(
    token,
    {
      onConnectionChanged: () => {
        changes += 1;
      },
      onTelemetry: (sample) => received.push(sample),
      onSimEvent: () => undefined,
      onAircraft: (message) => aircraftSeen.push(message),
      onRefused: (reason) => refusals.push(reason),
      onCompanionRequest: async () => ({
        title: 'Tour',
        lines: [{ text: 'Now · leg 1', style: 'heading' }],
      }),
    },
    logger,
  );
  const port = await server.listen(0);
  return { port, received, aircraftSeen, refusals, changes: () => changes };
}

const present = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing');
  return value;
};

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
    expect(server?.connectedPlugin?.xplaneVersion).toBe(12441);

    plugin.send(telemetry);
    await expect.poll(() => received.length).toBe(1);
    expect(received[0]?.latitude).toBe(50.4);
    plugin.close();
  });

  it('rejects a wrong token with a reason', async () => {
    const { port, refusals } = await start();
    const plugin = await connect(port);
    plugin.send(hello({ token: 'stolen' }));
    expect(await plugin.next()).toMatchObject({ type: PluginMessageType.rejected });
    expect(server?.connectedPlugin).toBeUndefined();
    expect(refusals[0]).toContain('wrong link token');
  });

  it('passes the aircraft on', async () => {
    const { port, aircraftSeen } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    plugin.send(aircraft);
    await expect.poll(() => aircraftSeen.length).toBe(1);
    expect(aircraftSeen[0]?.icao).toBe('C172');
    plugin.close();
  });

  it('answers the companion window with its text', async () => {
    const { port } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    plugin.send({ type: PluginMessageType.companionRequest });
    expect(await plugin.next()).toEqual({
      type: PluginMessageType.companion,
      title: 'Tour',
      lines: [{ text: 'Now · leg 1', style: 'heading' }],
    });
    plugin.close();
  });

  it('sends a command and resolves with the result of its id', async () => {
    const { port } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    const answer = present(server).command({
      command: PluginCommandKind.findAirports,
      idents: ['UKKK', 'ZZZZ'],
    });
    const command = await plugin.next();
    expect(command).toMatchObject({
      type: PluginMessageType.command,
      command: 'find-airports',
      idents: ['UKKK', 'ZZZZ'],
    });
    plugin.send({ type: 'command-result', id: command.id, ok: true, result: { found: ['UKKK'] } });
    await expect(answer).resolves.toEqual({ found: ['UKKK'] });
    plugin.close();
  });

  it('fails a command the plugin reports as failed', async () => {
    const { port } = await start();
    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    const answer = present(server).command({ command: PluginCommandKind.loadFlightPlan, fms: 'I' });
    const command = await plugin.next();
    plugin.send({ type: 'command-result', id: command.id, ok: false, error: 'no FMS' });
    await expect(answer).rejects.toMatchObject({
      code: PluginCommandErrorCode.failed,
      message: 'no FMS',
    });
    plugin.close();
  });

  it('fails commands without a plugin, on timeout, and on disconnect', async () => {
    const { port } = await start();
    const find = { command: PluginCommandKind.findAirports, idents: ['UKKK'] } as const;
    await expect(present(server).command(find)).rejects.toMatchObject({
      code: PluginCommandErrorCode.notConnected,
    });

    const plugin = await connect(port);
    plugin.send(hello());
    await plugin.next();
    await expect(present(server).command(find, 20)).rejects.toMatchObject({
      code: PluginCommandErrorCode.timeout,
    });
    await plugin.next();

    const pending = present(server).command(find);
    await plugin.next();
    plugin.close();
    await expect(pending).rejects.toMatchObject({ code: PluginCommandErrorCode.disconnected });
  });

  it('refuses a malformed command before sending it', async () => {
    await start();
    await expect(
      present(server).command({ command: PluginCommandKind.findAirports, idents: ['../x'] }),
    ).rejects.toMatchObject({ code: PluginCommandErrorCode.invalid });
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
