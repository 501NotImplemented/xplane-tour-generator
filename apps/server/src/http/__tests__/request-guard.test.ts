import { describe, expect, it } from 'vitest';
import { ApiHeader } from '@xtour/core';
import { RequestGuard } from '../request-guard';

const token = 'secret-token';
const port = 47615;
const guard = new RequestGuard(token, () => port);
const host = `127.0.0.1:${port}`;

describe('RequestGuard', () => {
  it('allows reads from our own host without a token', () => {
    expect(guard.check({ method: 'GET', headers: { host } })).toEqual({ allowed: true });
  });

  it('refuses foreign host names (DNS rebinding)', () => {
    const verdict = guard.check({ method: 'GET', headers: { host: `evil.example:${port}` } });
    expect(verdict.allowed).toBe(false);
  });

  it('refuses foreign origins', () => {
    const verdict = guard.check({
      method: 'GET',
      headers: { host, origin: 'https://evil.example' },
    });
    expect(verdict.allowed).toBe(false);
  });

  it('requires the session token for writes', () => {
    expect(guard.check({ method: 'POST', headers: { host } }).allowed).toBe(false);
    expect(
      guard.check({ method: 'POST', headers: { host, [ApiHeader.sessionToken]: 'wrong' } }).allowed,
    ).toBe(false);
    expect(
      guard.check({
        method: 'POST',
        headers: { host, origin: `http://localhost:${port}`, [ApiHeader.sessionToken]: token },
      }).allowed,
    ).toBe(true);
  });
});
