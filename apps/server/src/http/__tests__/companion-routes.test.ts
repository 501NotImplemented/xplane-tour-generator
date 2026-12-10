import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { ApiPath, type CompanionStatus } from '@xtour/core';
import { registerCompanionRoutes } from '../companion-routes';
import type { CompanionControl } from '../../companion/companion-control';

function app() {
  let status: CompanionStatus = {
    enabled: false,
    running: false,
    port: 47617,
    urls: [],
    code: null,
    devices: 2,
    error: null,
  };
  const calls: string[] = [];
  const control: CompanionControl = {
    status: () => status,
    setEnabled: async (enabled) => {
      calls.push(`enabled ${String(enabled)}`);
      status = { ...status, enabled, running: enabled };
      return status;
    },
    newCode: () => {
      calls.push('code');
      return status;
    },
    forget: () => {
      calls.push('forget');
      status = { ...status, devices: 0 };
      return status;
    },
  };
  const server = Fastify();
  registerCompanionRoutes(
    server as unknown as Parameters<typeof registerCompanionRoutes>[0],
    control,
  );
  return { server, calls };
}

describe('the companion endpoints of the app', () => {
  it('turns the companion on, makes codes and forgets devices', async () => {
    const { server, calls } = app();
    expect((await server.inject({ url: ApiPath.companion })).json()).toMatchObject({
      enabled: false,
    });
    const on = await server.inject({
      method: 'PUT',
      url: ApiPath.companion,
      payload: { enabled: true },
    });
    expect(on.json()).toMatchObject({ enabled: true, running: true });
    const bad = await server.inject({ method: 'PUT', url: ApiPath.companion, payload: {} });
    expect(bad.statusCode).toBe(400);
    await server.inject({ method: 'POST', url: ApiPath.companionCode });
    const forgot = await server.inject({ method: 'POST', url: ApiPath.companionForget });
    expect(forgot.json()).toMatchObject({ devices: 0 });
    expect(calls).toEqual(['enabled true', 'code', 'forget']);
    await server.close();
  });
});
