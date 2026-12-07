/**
 * The companion's own listener (plan, section 22.1, item 2): a separate
 * Fastify app on every network interface, started only while the
 * companion is on. It serves the page, takes a pairing code, and gives the
 * state to paired devices. Nothing else: no planning, no changes, no other
 * part of the application's API. The main server stays on 127.0.0.1.
 */
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { CompanionState } from '@xtour/core';
import { AllInterfacesHost } from '../server.constants';
import type { CompanionPairing } from './companion-pairing';

export const CompanionPath = {
  page: '/',
  script: '/companion.js',
  pair: '/pair',
  state: '/state',
} as const;

const HttpStatus = { ok: 200, unauthorized: 401, forbidden: 403, badRequest: 400 } as const;
const BearerPrefix = 'Bearer ';
const MaxBodyBytes = 1024;
const MaxCodeLength = 16;

const PairBody = z.object({ code: z.string().trim().min(1).max(MaxCodeLength) });

export interface CompanionServerOptions {
  readonly pairing: CompanionPairing;
  readonly state: () => Promise<CompanionState>;
  /** The page's HTML and script, in the UI language. */
  readonly page: () => { readonly html: string; readonly script: string };
}

const NoStore = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
} as const;

/** The companion's routes, apart from listening, so they can be tested with `inject`. */
export function companionApp(options: CompanionServerOptions): FastifyInstance {
  const app = Fastify({ bodyLimit: MaxBodyBytes });
  app.addHook('onSend', async (_request, reply) => {
    reply.headers(NoStore);
  });
  app.get(CompanionPath.page, async (_request, reply) =>
    reply.type('text/html; charset=utf-8').send(options.page().html),
  );
  app.get(CompanionPath.script, async (_request, reply) =>
    reply.type('text/javascript; charset=utf-8').send(options.page().script),
  );
  app.post(CompanionPath.pair, async (request, reply) => {
    const body = PairBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'bad-request' });
    const token = options.pairing.pair(body.data.code);
    if (token === undefined) return reply.code(HttpStatus.forbidden).send({ error: 'wrong-code' });
    return { token };
  });
  app.get(CompanionPath.state, async (request, reply) => {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith(BearerPrefix) ? header.slice(BearerPrefix.length) : undefined;
    if (!options.pairing.valid(token)) {
      return reply.code(HttpStatus.unauthorized).send({ error: 'not-paired' });
    }
    return options.state();
  });
  return app;
}

/** Starts and stops the companion's listener. */
export class CompanionServer {
  private app: FastifyInstance | undefined;

  constructor(private readonly options: CompanionServerOptions) {}

  running(): boolean {
    return this.app !== undefined;
  }

  async start(port: number): Promise<void> {
    if (this.app !== undefined) return;
    const app = companionApp(this.options);
    await app.listen({ host: AllInterfacesHost, port });
    this.app = app;
  }

  async stop(): Promise<void> {
    const app = this.app;
    this.app = undefined;
    await app?.close();
  }
}
