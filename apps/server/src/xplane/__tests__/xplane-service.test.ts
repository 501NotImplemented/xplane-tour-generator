// The service over a fake plugin link, installer and tour library.
import { describe, expect, it } from 'vitest';
import type { PluginInstallState, Tour } from '@xtour/core';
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
  legs: [{ waypoints: [] }],
} as unknown as Tour;

function setup(answer: (command: PluginCommand) => unknown = () => ({ found: [] })) {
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
    writeConnectionFile: async () => true,
    onChanged: () => {
      changed += 1;
    },
    now: () => new Date('2026-12-04T12:00:00Z'),
  });
  return {
    service,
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
});
