/**
 * The community catalog endpoints (Phase 4): the catalogs the user
 * follows, their tours, and downloading one into the library.
 */
import type { FastifyInstance, RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import {
  CatalogError,
  CatalogErrorCode,
  PackageError,
  isCatalogUrl,
  type CatalogService,
} from '@xtour/api';
import { ApiPath, CatalogSettingsLimit, type CatalogSettings } from '@xtour/core';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export interface CatalogRoutesService {
  readonly service: CatalogService;
  readonly settings: () => CatalogSettings;
  readonly setUrls: (urls: readonly string[]) => Promise<void>;
}

const CatalogUrl = z
  .string()
  .trim()
  .max(CatalogSettingsLimit.maxUrlLength)
  .refine(isCatalogUrl, 'an https:// address of a catalog index');
const UrlsBody = z.object({
  urls: z.array(CatalogUrl).max(CatalogSettingsLimit.maxCatalogs),
});
const BrowseQuery = z.object({ refresh: z.enum(['true', 'false']).optional() });
const InstallBody = z.object({ url: CatalogUrl, id: z.uuid() });

const CatalogErrorStatus: Readonly<Record<CatalogErrorCode, number>> = {
  [CatalogErrorCode.notFollowed]: HttpStatus.badRequest,
  [CatalogErrorCode.noSuchTour]: HttpStatus.notFound,
  [CatalogErrorCode.checksum]: HttpStatus.badGateway,
  [CatalogErrorCode.installed]: HttpStatus.conflict,
};

export function registerCatalogRoutes(app: HttpApp, catalog: CatalogRoutesService): void {
  app.get(ApiPath.settingsCatalogs, async () => catalog.settings());

  app.put(ApiPath.settingsCatalogs, async (request, reply) => {
    const body = UrlsBody.safeParse(request.body);
    if (!body.success)
      return reply.code(HttpStatus.badRequest).send({ error: 'https:// catalog addresses needed' });
    await catalog.setUrls([...new Set(body.data.urls)]);
    return catalog.settings();
  });

  app.get(ApiPath.catalog, async (request) => {
    const query = BrowseQuery.safeParse(request.query);
    return catalog.service.browse(query.success && query.data.refresh === 'true');
  });

  app.post(ApiPath.catalogInstall, async (request, reply) => {
    const body = InstallBody.safeParse(request.body);
    if (!body.success)
      return reply
        .code(HttpStatus.badRequest)
        .send({ error: 'catalog address and tour id needed' });
    try {
      return await catalog.service.install(body.data.url, body.data.id);
    } catch (error) {
      if (error instanceof CatalogError)
        return reply
          .code(CatalogErrorStatus[error.code])
          .send({ error: error.message, code: error.code });
      if (error instanceof PackageError)
        return reply
          .code(HttpStatus.unprocessable)
          .send({ error: error.message, code: error.code });
      request.log.warn({ err: error, url: body.data.url }, 'catalog download failed');
      return reply
        .code(HttpStatus.badGateway)
        .send({ error: error instanceof Error ? error.message : 'download failed' });
    }
  });
}
