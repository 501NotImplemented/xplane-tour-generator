/**
 * The app's own endpoints of the companion (plan, section 22.1, item 2):
 * its state, turning it on and off, a new pairing code, forgetting the
 * paired devices. On the loopback server behind the session token; the
 * companion's listener on the network has none of these.
 */
import type { FastifyInstance, RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { ApiPath } from '@xtour/core';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';
import type { CompanionControl } from '../companion/companion-control';

const EnabledBody = z.object({ enabled: z.boolean() });

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export function registerCompanionRoutes(app: HttpApp, companion: CompanionControl): void {
  app.get(ApiPath.companion, async () => companion.status());
  app.put(ApiPath.companion, async (request, reply) => {
    const body = EnabledBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: 'enabled needed' });
    return companion.setEnabled(body.data.enabled);
  });
  app.post(ApiPath.companionCode, async () => companion.newCode());
  app.post(ApiPath.companionForget, async () => companion.forget());
}
