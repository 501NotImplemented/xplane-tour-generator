/**
 * The HTTP surface of the local server: the UI page, the JSON API and the
 * event stream. Route handlers stay thin; they validate input with Zod and
 * delegate to the services passed in, so the same services can later be
 * reached from the CLI and the MCP server (plan, section 15).
 */
import Fastify, { LogController } from 'fastify';
import fastifyStatic from '@fastify/static';
import { z } from 'zod';
import {
  AllI18nNamespaces,
  ApiPath,
  Application,
  ServerEvent,
  SourceLocale,
  type HealthResponse,
  type I18nNamespace,
  type LocalesResponse,
  type XPlaneLinkStatus,
} from '@xtour/core';
import type { Logger } from '../logging';
import type { LocaleStore } from '../i18n/locale-store';
import { HttpStatus, MillisecondsPerSecond } from '../server.constants';
import type { EventHub } from './event-hub';
import type { RequestGuard } from './request-guard';

export interface HttpServerServices {
  readonly logger: Logger;
  readonly guard: RequestGuard;
  readonly events: EventHub;
  readonly locales: LocaleStore;
  readonly webRoot: string;
  readonly startedAt: number;
  readonly uiLanguage: () => string;
  readonly setUiLanguage: (language: string) => Promise<void>;
  readonly openWindow: () => void;
  readonly xplaneStatus: () => XPlaneLinkStatus;
}

const UiLanguageBody = z.object({ language: z.string().min(1) });
const I18nResourcesParams = z.object({
  locale: z.string().min(1),
  namespace: z.enum(AllI18nNamespaces as [I18nNamespace, ...I18nNamespace[]]),
});

export type HttpServer = Awaited<ReturnType<typeof createHttpServer>>;

export async function createHttpServer(services: HttpServerServices) {
  const app = Fastify({
    loggerInstance: services.logger,
    logController: new LogController({ disableRequestLogging: true }),
  });

  app.addHook('onRequest', async (request, reply) => {
    const verdict = services.guard.check({ method: request.method, headers: request.headers });
    if (!verdict.allowed) {
      services.logger.warn({ url: request.url, reason: verdict.reason }, 'request refused');
      return reply.code(verdict.status).send({ error: verdict.reason });
    }
    return undefined;
  });

  app.get(ApiPath.health, async (): Promise<HealthResponse> => ({
    application: Application.displayName,
    version: Application.version,
    uptimeSeconds: Math.floor((Date.now() - services.startedAt) / MillisecondsPerSecond),
    uiLanguage: services.uiLanguage(),
  }));

  app.get(ApiPath.events, (request, reply) => {
    reply.hijack();
    services.events.attach(reply.raw);
    services.events.send(reply.raw, ServerEvent.hello, { uiLanguage: services.uiLanguage() });
  });

  app.post(ApiPath.instanceOpenWindow, async (_request, reply) => {
    services.openWindow();
    return reply.code(HttpStatus.noContent).send();
  });

  app.put(ApiPath.settingsUiLanguage, async (request, reply) => {
    const body = UiLanguageBody.safeParse(request.body);
    if (!body.success) return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
    if (!services.locales.has(body.data.language)) {
      return reply.code(HttpStatus.badRequest).send({ error: 'unknown language' });
    }
    await services.setUiLanguage(body.data.language);
    services.events.broadcast(ServerEvent.uiLanguageChanged, { uiLanguage: body.data.language });
    return reply.code(HttpStatus.noContent).send();
  });

  app.get(ApiPath.i18nLocales, async (): Promise<LocalesResponse> => ({
    sourceLocale: SourceLocale,
    locales: services.locales.summaries(),
    issues: services.locales.report(),
  }));

  app.get(ApiPath.i18nResources, async (request, reply) => {
    const params = I18nResourcesParams.safeParse(request.params);
    if (!params.success)
      return reply.code(HttpStatus.notFound).send({ error: 'unknown namespace' });
    const resources = services.locales.resources(params.data.locale, params.data.namespace);
    if (resources === undefined) {
      return reply.code(HttpStatus.notFound).send({ error: 'unknown locale' });
    }
    return resources;
  });

  app.get(ApiPath.xplaneStatus, async (): Promise<XPlaneLinkStatus> => services.xplaneStatus());

  app.post(ApiPath.i18nReload, async (_request, reply) => {
    await services.locales.reload();
    services.events.broadcast(ServerEvent.localesReloaded, {});
    return reply.code(HttpStatus.noContent).send();
  });

  await app.register(fastifyStatic, { root: services.webRoot, index: ['index.html'] });

  app.addHook('onClose', async () => services.events.closeAll());
  return app;
}
