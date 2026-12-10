import { describe, expect, it } from 'vitest';
import { CompanionPairing } from '../companion-pairing';
import { companionControl, lanAddresses } from '../companion-control';

function control(failStart = false) {
  let enabled = false;
  let running = false;
  const pairing = new CompanionPairing(() => new Date('2027-06-15T09:00:00Z'), {
    int: () => 42,
    token: () => 'token',
  });
  const target = companionControl({
    pairing,
    server: {
      start: async () => {
        if (failStart) throw new Error('port taken');
        running = true;
      },
      stop: async () => {
        running = false;
      },
      running: () => running,
    },
    settings: () => ({ enabled, port: 47617 }),
    saveEnabled: async (value) => {
      enabled = value;
    },
    addresses: () => ['192.168.1.20'],
  });
  return { target, pairing };
}

describe('turning the companion on and off', () => {
  it('starts the listener with a code, and stops it forgetting every device', async () => {
    const { target, pairing } = control();
    expect(target.status()).toMatchObject({ enabled: false, running: false, urls: [], code: null });
    const on = await target.setEnabled(true);
    expect(on).toMatchObject({
      enabled: true,
      running: true,
      urls: ['http://192.168.1.20:47617/'],
    });
    expect(on.code?.code).toBe('000042');
    pairing.pair('000042');
    expect(target.status().devices).toBe(1);
    const off = await target.setEnabled(false);
    expect(off).toMatchObject({ enabled: false, running: false, devices: 0, code: null });
  });

  it('says why the listener did not start', async () => {
    const { target } = control(true);
    expect(await target.setEnabled(true)).toMatchObject({
      running: false,
      error: 'port taken',
      code: null,
    });
  });

  it('lists IPv4 addresses other than loopback', () => {
    expect(
      lanAddresses({
        lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
        eth: [
          { address: '192.168.1.20', family: 'IPv4', internal: false },
          { address: 'fe80::1', family: 'IPv6', internal: false },
        ],
      } as unknown as Parameters<typeof lanAddresses>[0]),
    ).toEqual(['192.168.1.20']);
  });
});
