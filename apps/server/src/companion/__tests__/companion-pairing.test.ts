import { describe, expect, it } from 'vitest';
import { CompanionPairing, CompanionPairingLimit } from '../companion-pairing';

function pairing() {
  let time = new Date('2027-06-15T06:00:00Z').getTime();
  let tokens = 0;
  const target = new CompanionPairing(() => new Date(time), {
    int: () => 4321,
    token: () => `token-${(tokens += 1)}`,
  });
  return { target, later: (minutes: number) => (time += minutes * 60_000) };
}

describe('companion pairing', () => {
  it('gives a token for the code once, and knows the token', () => {
    const { target } = pairing();
    expect(target.newCode()).toEqual({ code: '004321', expiresAt: '2027-06-15T06:10:00.000Z' });
    expect(target.valid('token-1')).toBe(false);
    expect(target.pair('004321')).toBe('token-1');
    expect(target.valid('token-1')).toBe(true);
    expect(target.pair('004321')).toBeUndefined();
    expect(target.code()).toBeUndefined();
    expect(target.devices()).toBe(1);
  });

  it('refuses an expired code', () => {
    const { target, later } = pairing();
    target.newCode();
    later(CompanionPairingLimit.codeMinutes);
    expect(target.code()).toBeUndefined();
    expect(target.pair('004321')).toBeUndefined();
  });

  it('drops the code after too many wrong tries', () => {
    const { target } = pairing();
    target.newCode();
    for (let attempt = 0; attempt < CompanionPairingLimit.maxWrongTries; attempt += 1) {
      expect(target.pair('000000')).toBeUndefined();
    }
    expect(target.pair('004321')).toBeUndefined();
  });

  it('forgets every device', () => {
    const { target } = pairing();
    target.newCode();
    const token = target.pair('004321');
    target.forget();
    expect(target.valid(token)).toBe(false);
    expect(target.valid(undefined)).toBe(false);
  });
});
