// The service over a fake plugin link, installer and tour library.
import { describe, expect, it } from 'vitest';
import type { AirportDetail, PluginInstallState, RecorderStatus, Tour } from '@xtour/core';
import { PluginCommandKind, type PluginCommand } from '@xtour/xplane';
import { XPlaneStatusTracker } from '../xplane-integration';
import { XPlaneService, XPlaneServiceErrorCode } from '../xplane-service';

const TourId = '0b7c1c1e-7c1a-4d2e-9c55-1f8e2a3b4c5d';
const stop = (ident: string, latitude: number) => ({
  ident,
  name: ident,
  latitude,
  longitude: 30,
  elevationFeet: 500,
});
const tour = {
  id: TourId,
  stops: [stop('UKKK', 50.4), stop('UKBB', 50.3)],
  legs: [{ waypoints: [], departAt: '2026-07-01T07:30:00Z' }],
} as unknown as Tour;

const cessna = {
  icao: 'C172',
  tailNumber: 'N172SP',
  relativePath: 'Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf',
  maxWeightKg: 1157,
};

function setup(
  answer: (command: PluginCommand) => unknown = () => ({ found: [] }),
  aircraft: typeof cessna | null = cessna,
  recorder: Pick<RecorderStatus, 'state' | 'current'> = { state: 'idle', current: null },
  /** Airports only a scenery folder has. */
  notInXPlane: readonly string[] = [],
) {
  const sent: PluginCommand[] = [];
  let changed = 0;
  let connected = false;
  let state: PluginInstallState = {
    installedVersion: '0.1.0',
    bundledVersion: '0.2.0',
    updateAvailable: true,
  };
  const tracker = new XPlaneStatusTracker('C:/X-Plane 12', true, () =>
    connected ? { pluginVersion: '0.2.0', xplaneVersion: 12441 } : undefined,
  );
  const service = new XPlaneService({
    tracker,
    installer: {
      state: async () => state,
      install: async (running) => {
        if (running) throw new Error('running');
        state = { ...state, installedVersion: '0.2.0', updateAvailable: false };
        return { version: '0.2.0', protocol: 2 };
      },
    },
    link: {
      get connectedPlugin() {
        return connected ? {} : undefined;
      },
      command: async (command) => {
        sent.push(command);
        return answer(command);
      },
    },
    tours: { get: async (id) => (id === TourId ? tour : undefined) },
    airportStarts: (ident) =>
      ident === 'UKKK'
        ? {
            ident,
            ramps: [
              { name: 'Stand 1', type: 'gate', aircraftTypes: 'jets' },
              { name: 'GA 2', type: 'tie_down', aircraftTypes: 'props' },
            ],
            runways: ['08', '26'],
          }
        : undefined,
    airport: (ident) =>
      ({
        ident,
        ...(notInXPlane.includes(ident) ? { notInXPlane: true } : {}),
        sceneryPacks: [{ packName: 'My Pack', kind: 'available', file: 'D:/My Pack.zip' }],
      }) as unknown as AirportDetail,
    lastAircraft: async () => aircraft,
    recorder: () => recorder,
    writeConnectionFile: async () => true,
    onChanged: () => {
      changed += 1;
    },
    now: () => new Date('2026-12-04T12:00:00Z'),
  });
  return {
    service,
    tracker,
    sent,
    changed: () => changed,
    connect: () => {
      connected = true;
    },
  };
}

describe('XPlaneService', () => {
  it('reports the plugin state and installs, telling the UI', async () => {
    const { service, changed } = setup();
    await service.refreshPluginState();
    expect(service.status().plugin.updateAvailable).toBe(true);
    const { status, installed } = await service.installPlugin();
    expect(installed.version).toBe('0.2.0');
    expect(status.plugin).toEqual({
      installedVersion: '0.2.0',
      bundledVersion: '0.2.0',
      updateAvailable: false,
    });
    expect(changed()).toBe(2);
  });

  it('starts using another X-Plane folder at once, telling the UI', async () => {
    const { service, changed } = setup();
    await service.useInstallation('D:/X-Plane 12');
    expect(service.status()).toMatchObject({
      installationPath: 'D:/X-Plane 12',
      pluginInstalled: true,
      plugin: { installedVersion: '0.1.0', bundledVersion: '0.2.0' },
    });
    expect(changed()).toBe(1);
  });

  it('does not install while X-Plane has the plugin loaded', async () => {
    const { service, connect } = setup();
    connect();
    await expect(service.installPlugin()).rejects.toThrow('running');
  });

  it('splits idents into found and missing, normalized and once each', async () => {
    const { service, sent } = setup(() => ({ found: ['UKKK'] }));
    expect(await service.findAirports(['ukkk', 'UKKK', ' ZZZZ '])).toEqual({
      found: ['UKKK'],
      missing: ['ZZZZ'],
    });
    expect(sent).toEqual([{ command: PluginCommandKind.findAirports, idents: ['UKKK', 'ZZZZ'] }]);
  });

  it('does not start a flight where X-Plane has no airport yet, and names the pack', async () => {
    const { service, sent, connect } = setup(undefined, cessna, undefined, ['UKKK']);
    connect();
    await expect(service.legStarts(TourId, 0)).rejects.toMatchObject({
      code: XPlaneServiceErrorCode.notInstalled,
      message: expect.stringContaining('My Pack'),
    });
    await expect(
      service.flyLeg({ tourId: TourId, leg: 0, time: 'now', start: undefined }),
    ).rejects.toMatchObject({ code: XPlaneServiceErrorCode.notInstalled });
    expect(sent).toEqual([]);
  });

  it('says when X-Plane does not have the destination yet', async () => {
    const { service, connect } = setup(undefined, cessna, undefined, ['UKBB']);
    connect();
    expect((await service.legStarts(TourId, 0)).notInXPlane).toEqual(['UKBB']);
  });

  it('refuses an unexpected answer', async () => {
    const { service } = setup(() => ({ found: 'UKKK' }));
    await expect(service.findAirports(['UKKK'])).rejects.toMatchObject({
      code: XPlaneServiceErrorCode.badAnswer,
    });
  });

  it('loads a leg as an FMS plan', async () => {
    const { service, sent } = setup(() => undefined);
    expect(await service.loadLeg(TourId, 0)).toEqual({ from: 'UKKK', to: 'UKBB' });
    const command = sent[0];
    expect(command?.command).toBe(PluginCommandKind.loadFlightPlan);
    const fms = command?.command === PluginCommandKind.loadFlightPlan ? command.fms : '';
    expect(fms).toContain('ADEP UKKK');
    expect(fms).toContain('ADES UKBB');
    expect(fms).toContain('CYCLE 2612');
  });

  it('refuses unknown tours and legs', async () => {
    const { service } = setup();
    await expect(service.loadLeg(TourId, 1)).rejects.toMatchObject({
      code: XPlaneServiceErrorCode.noSuchLeg,
    });
    await expect(service.loadLeg('11111111-1111-4111-8111-111111111111', 0)).rejects.toMatchObject({
      code: XPlaneServiceErrorCode.noSuchTour,
    });
  });

  it('lists where a leg can start and suggests a ramp for the aircraft', async () => {
    const { service } = setup();
    expect(await service.legStarts(TourId, 0)).toMatchObject({
      suggested: { kind: 'ramp', name: 'GA 2' },
      aircraftPath: cessna.relativePath,
    });
  });

  it('starts a new flight at the departure, then hands over the flight plan', async () => {
    const { service, sent } = setup(() => ({ code: 0 }));
    expect(await service.flyLeg({ tourId: TourId, leg: 0, time: 'planned' })).toEqual({
      outcome: 'success',
      from: 'UKKK',
      to: 'UKBB',
      start: { kind: 'ramp', name: 'GA 2' },
      aircraftPath: cessna.relativePath,
    });
    const command = sent[0];
    if (command?.command !== PluginCommandKind.initFlight) throw new Error('not init-flight');
    expect(JSON.parse(command.flight)).toEqual({
      aircraft: { path: cessna.relativePath },
      ramp_start: { airport_id: 'UKKK', ramp: 'GA 2' },
      gmt_time: { day_of_year: 181, time_in_24_hours: 7.5 },
      weather: 'use_real_weather',
    });
    expect(command.fms).toContain('ADES UKBB');
  });

  it('reports what X-Plane refused, and needs an aircraft', async () => {
    const refused = setup(() => ({ code: 6 }));
    const runway = { kind: 'runway', name: '99' } as const;
    expect(
      await refused.service.flyLeg({ tourId: TourId, leg: 0, start: runway, time: 'now' }),
    ).toMatchObject({ outcome: 'missing-runway', start: runway });
    const none = setup(() => ({ code: 0 }), null);
    await expect(
      none.service.flyLeg({ tourId: TourId, leg: 0, time: 'now' }),
    ).rejects.toMatchObject({ code: XPlaneServiceErrorCode.noAircraft });
  });

  it('warns of a flight under way and starts a leg only when the pilot ends it', async () => {
    const airborne = {
      state: 'airborne',
      current: {
        startedAt: '2026-12-04T11:00:00Z',
        airborneSeconds: 1800,
        distanceNm: 60,
        departure: 'UKKJ',
        startedAirborne: false,
      },
    } as const;
    const { service, sent, connect } = setup(() => ({ code: 0 }), cessna, airborne);
    // Not connected: X-Plane has no flight to end.
    expect((await service.legStarts(TourId, 0)).activeFlight).toBeNull();
    connect();
    expect((await service.legStarts(TourId, 0)).activeFlight).toEqual({
      state: 'airborne',
      departure: 'UKKJ',
      airborneSeconds: 1800,
    });
    await expect(service.flyLeg({ tourId: TourId, leg: 0, time: 'now' })).rejects.toMatchObject({
      code: XPlaneServiceErrorCode.activeFlight,
    });
    expect(sent).toEqual([]);
    expect(
      (await service.flyLeg({ tourId: TourId, leg: 0, time: 'now', replaceFlight: true })).outcome,
    ).toBe('success');
  });

  it('sees a flight from the telemetry when the recorder is off', async () => {
    const { service, tracker, connect } = setup();
    connect();
    const telemetry = (values: Record<string, number>) =>
      tracker.recordTelemetry({ type: 'telemetry', simTimeSeconds: 1, ...values } as never);
    telemetry({ onGroundAny: 1, groundSpeedMetersPerSecond: 0.2 });
    expect(service.activeFlight()).toBeNull();
    telemetry({ onGroundAny: 1, groundSpeedMetersPerSecond: 6 });
    expect(service.activeFlight()?.state).toBe('taxi-out');
    telemetry({ onGroundAny: 0, groundSpeedMetersPerSecond: 50 });
    expect(service.activeFlight()?.state).toBe('airborne');
  });
});
