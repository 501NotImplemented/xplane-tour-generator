import { describe, expect, it } from 'vitest';
import type { CompanionState } from '@xtour/core';
import { CompanionPairing } from '../companion-pairing';
import { CompanionPath, companionApp } from '../companion-server';

const state = {
  tour: null,
  flight: null,
  current: null,
  next: null,
  metar: null,
  liveRules: [],
  checklist: [],
  at: '2027-06-15T09:00:00.000Z',
} satisfies CompanionState;

function app() {
  const pairing = new CompanionPairing(() => new Date('2027-06-15T09:00:00Z'), {
    int: () => 123456,
    token: () => 'device-token',
  });
  return {
    pairing,
    app: companionApp({
      pairing,
      state: async () => state,
      page: () => ({ html: '<!doctype html><p>page</p>', script: 'void 0;' }),
    }),
  };
}

describe('the companion listener', () => {
  it('serves the page with strict headers', async () => {
    const { app: target } = app();
    const page = await target.inject({ method: 'GET', url: CompanionPath.page });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
  });

  it('gives the state only to a paired device', async () => {
    const { app: target, pairing } = app();
    expect((await target.inject({ method: 'GET', url: CompanionPath.state })).statusCode).toBe(401);
    pairing.newCode();
    const wrong = await target.inject({
      method: 'POST',
      url: CompanionPath.pair,
      payload: { code: '000000' },
    });
    expect(wrong.statusCode).toBe(403);
    const paired = await target.inject({
      method: 'POST',
      url: CompanionPath.pair,
      payload: { code: '123456' },
    });
    expect(paired.json()).toEqual({ token: 'device-token' });
    const answer = await target.inject({
      method: 'GET',
      url: CompanionPath.state,
      headers: { authorization: 'Bearer device-token' },
    });
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual(state);
  });

  it('has nothing else', async () => {
    const { app: target } = app();
    for (const url of ['/api/tours', '/api/companion', '/events']) {
      expect((await target.inject({ method: 'GET', url })).statusCode).toBe(404);
    }
  });
});
