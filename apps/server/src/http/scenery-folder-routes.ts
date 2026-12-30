/** The scenery folders over HTTP: list, choose, forget, read again. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { FastifyInstance, FastifyReply, RawServerDefault } from 'fastify';
import { z } from 'zod';
import { ApiPath } from '@xtour/core';
import {
  SceneryFolderError,
  SceneryFolderErrorCode,
  type SceneryFoldersService,
} from '../airports/scenery-folders-service';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';

const Limit = { path: 4096, idents: 400, identsText: 8000 } as const;

const FolderBody = z.object({ path: z.string().trim().min(1).max(Limit.path) });
const ScanBody = z.object({ path: z.string().trim().min(1).max(Limit.path).optional() });
const IdentsQuery = z.object({
  idents: z
    .string()
    .max(Limit.identsText)
    .transform((text) => text.split(',').filter((ident) => ident !== ''))
    .pipe(z.array(z.string()).max(Limit.idents)),
});

const ErrorStatus: Readonly<Record<SceneryFolderErrorCode, number>> = {
  [SceneryFolderErrorCode.notAFolder]: HttpStatus.badRequest,
  [SceneryFolderErrorCode.alreadyChosen]: HttpStatus.conflict,
  [SceneryFolderErrorCode.unknownFolder]: HttpStatus.notFound,
};

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export function registerSceneryFolderRoutes(app: HttpApp, folders: SceneryFoldersService): void {
  const handle =
    <T>(schema: z.ZodType<T>, work: (input: T) => Promise<unknown>) =>
    async (request: { body: unknown }, reply: FastifyReply) => {
      const body = schema.safeParse(request.body ?? {});
      if (!body.success) {
        return reply.code(HttpStatus.badRequest).send({ error: body.error.issues });
      }
      try {
        return await work(body.data);
      } catch (error) {
        if (!(error instanceof SceneryFolderError)) throw error;
        return reply.code(ErrorStatus[error.code]).send({ error: error.message, code: error.code });
      }
    };

  app.get(ApiPath.sceneryFolders, async () => folders.status());
  app.post(
    ApiPath.sceneryFolders,
    handle(FolderBody, ({ path }) => folders.add(path)),
  );
  app.post(
    ApiPath.sceneryFoldersRemove,
    handle(FolderBody, ({ path }) => folders.remove(path)),
  );
  app.post(
    ApiPath.sceneryFoldersScan,
    handle(ScanBody, ({ path }) => folders.scan(path)),
  );
  app.get(ApiPath.sceneryToInstall, async (request, reply) => {
    const query = IdentsQuery.safeParse(request.query);
    if (!query.success) {
      return reply.code(HttpStatus.badRequest).send({ error: query.error.issues });
    }
    return folders.toInstall(query.data.idents);
  });
}
