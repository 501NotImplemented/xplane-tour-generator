/**
 * Pairing a tablet or phone with the companion page (plan, section 22.1,
 * item 2): the app shows a one-time code; the device sends it once and gets
 * a token it keeps. A code is six digits, works once, expires after ten
 * minutes, and is dropped after five wrong tries. Tokens live in memory
 * only: after a restart the device pairs again.
 */
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const CompanionPairingLimit = {
  codeDigits: 6,
  codeMinutes: 10,
  maxWrongTries: 5,
  tokenBytes: 32,
  maxDevices: 10,
} as const;

const MillisecondsPerMinute = 60_000;
const DecimalBase = 10;

export interface PairingCode {
  readonly code: string;
  readonly expiresAt: string;
}

export class CompanionPairing {
  private current: { code: string; expires: number; wrong: number } | undefined;
  private readonly tokens = new Map<string, { pairedAt: string }>();

  constructor(
    private readonly now: () => Date = () => new Date(),
    private readonly random: { int: (max: number) => number; token: () => string } = {
      int: (max) => randomInt(max),
      token: () => randomBytes(CompanionPairingLimit.tokenBytes).toString('hex'),
    },
  ) {}

  /** A new code; the one before stops working. */
  newCode(): PairingCode {
    const max = DecimalBase ** CompanionPairingLimit.codeDigits;
    const code = String(this.random.int(max)).padStart(CompanionPairingLimit.codeDigits, '0');
    const expires =
      this.now().getTime() + CompanionPairingLimit.codeMinutes * MillisecondsPerMinute;
    this.current = { code, expires, wrong: 0 };
    return { code, expiresAt: new Date(expires).toISOString() };
  }

  /** The code in force, if any. */
  code(): PairingCode | undefined {
    if (this.current === undefined || this.current.expires <= this.now().getTime())
      return undefined;
    return { code: this.current.code, expiresAt: new Date(this.current.expires).toISOString() };
  }

  /** A token for the right code (used up then); undefined otherwise. */
  pair(code: string): string | undefined {
    const current = this.current;
    if (current === undefined || current.expires <= this.now().getTime()) return undefined;
    const given = Buffer.from(code.trim());
    const expected = Buffer.from(current.code);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      current.wrong += 1;
      if (current.wrong >= CompanionPairingLimit.maxWrongTries) this.current = undefined;
      return undefined;
    }
    this.current = undefined;
    // The oldest device makes room for a new one.
    if (this.tokens.size >= CompanionPairingLimit.maxDevices) {
      const oldest = this.tokens.keys().next().value;
      if (oldest !== undefined) this.tokens.delete(oldest);
    }
    const token = this.random.token();
    this.tokens.set(token, { pairedAt: this.now().toISOString() });
    return token;
  }

  /** Whether the token belongs to a paired device. */
  valid(token: string | undefined): boolean {
    return token !== undefined && token !== '' && this.tokens.has(token);
  }

  devices(): number {
    return this.tokens.size;
  }

  /** Every device must pair again; the code is dropped too. */
  forget(): void {
    this.tokens.clear();
    this.current = undefined;
  }
}
