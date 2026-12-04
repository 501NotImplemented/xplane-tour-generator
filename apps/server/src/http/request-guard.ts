/**
 * Protection of the local server against other programs and web pages.
 *
 * Listening on 127.0.0.1 keeps other machines out, but not web pages open in
 * the user's browser: any page can send requests to a localhost port. Three
 * checks close that gap (plan, section 15):
 *
 * 1. **Host header.** A DNS-rebinding attack makes `evil.example` resolve to
 *    127.0.0.1; the browser then sends `Host: evil.example`. Only the loopback
 *    names with our port are accepted.
 * 2. **Origin header.** Browsers attach it to cross-origin and state-changing
 *    requests. When present, it must be our own origin.
 * 3. **Session token.** Every request that changes state must carry the token
 *    generated at start and handed to the UI window in the URL fragment (the
 *    fragment never leaves the browser). A foreign page cannot read it.
 *
 * Read-only requests need no token, so the UI can load before it has one.
 */
import { timingSafeEqual } from 'node:crypto';
import { ApiHeader } from '@xtour/core';
import { HttpStatus, LoopbackHostNames } from '../server.constants';

export interface GuardedRequest {
  readonly method: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

export type GuardVerdict =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly status: number; readonly reason: string };

const SafeMethods: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

export class RequestGuard {
  constructor(
    private readonly sessionToken: string,
    private readonly portOf: () => number,
  ) {}

  check(request: GuardedRequest): GuardVerdict {
    const allowedHosts = LoopbackHostNames.map((name) => `${name}:${this.portOf()}`);

    const host = singleHeader(request.headers['host']);
    if (host === undefined || !allowedHosts.includes(host.toLowerCase())) {
      return deny(HttpStatus.misdirectedRequest, `host "${host ?? ''}" is not this server`);
    }

    const origin = singleHeader(request.headers['origin']);
    if (origin !== undefined) {
      const allowedOrigins = allowedHosts.map((allowedHost) => `http://${allowedHost}`);
      if (!allowedOrigins.includes(origin.toLowerCase())) {
        return deny(HttpStatus.forbidden, `origin "${origin}" is not allowed`);
      }
    }

    if (!SafeMethods.has(request.method.toUpperCase())) {
      const token = singleHeader(request.headers[ApiHeader.sessionToken]);
      if (token === undefined || !tokensEqual(token, this.sessionToken)) {
        return deny(HttpStatus.forbidden, 'missing or wrong session token');
      }
    }
    return { allowed: true };
  }
}

function deny(status: number, reason: string): GuardVerdict {
  return { allowed: false, status, reason };
}

function singleHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function tokensEqual(received: string, expected: string): boolean {
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return (
    receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes)
  );
}
