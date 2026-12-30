/**
 * The X-Plane endpoints (M6): install or update the plugin, check airports
 * against the simulator's navigation data, load a tour leg into the FMS/GPS,
 * start a new flight at a leg's departure (M8).
 */
import type { FastifyInstance, FastifyReply, RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { ApiPath, FlightStartKind, FlightTimeKind } from '@xtour/core';
import { MaxFindAirportsIdents } from '@xtour/xplane';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';
import { PluginCommandError, PluginCommandErrorCode } from '../xplane/plugin-link-server';
import { PluginInstallError, PluginInstallErrorCode } from '../xplane/plugin-installer';
import {
  XPlaneServiceError,
  XPlaneServiceErrorCode,
  type XPlaneService,
} from '../xplane/xplane-service';

const MaxIdentLength = 8;

/** The UI asks the user first; the body says so. */
const InstallBody = z.object({ confirm: z.literal(true) });
const FindAirportsBody = z.object({
  idents: z
    .array(
      z
        .string()
        .regex(/^[A-Za-z0-9-]+$/)
        .max(MaxIdentLength),
    )
    .min(1)
    .max(MaxFindAirportsIdents),
});
const LoadLegBody = z.object({ tourId: z.uuid(), leg: z.number().int().nonnegative() });
const MaxStartNameLength = 64;
const FlyLegBody = LoadLegBody.extend({
  start: z
    .object({
      kind: z.enum([FlightStartKind.ramp, FlightStartKind.runway]),
      name: z.string().min(1).max(MaxStartNameLength),
    })
    .optional(),
  time: z.enum([FlightTimeKind.planned, FlightTimeKind.now]),
  replaceFlight: z.boolean().optional(),
});

const InstallStatus: Readonly<Record<PluginInstallErrorCode, number>> = {
  [PluginInstallErrorCode.noXPlane]: HttpStatus.conflict,
  [PluginInstallErrorCode.noBundle]: HttpStatus.notFound,
  [PluginInstallErrorCode.xplaneRunning]: HttpStatus.conflict,
  [PluginInstallErrorCode.locked]: HttpStatus.conflict,
};
const CommandStatus: Readonly<Record<PluginCommandErrorCode, number>> = {
  [PluginCommandErrorCode.notConnected]: HttpStatus.serviceUnavailable,
  [PluginCommandErrorCode.disconnected]: HttpStatus.serviceUnavailable,
  [PluginCommandErrorCode.timeout]: HttpStatus.serviceUnavailable,
  [PluginCommandErrorCode.invalid]: HttpStatus.unprocessable,
  [PluginCommandErrorCode.failed]: HttpStatus.unprocessable,
};
const ServiceStatus: Readonly<Record<XPlaneServiceErrorCode, number>> = {
  [XPlaneServiceErrorCode.noSuchTour]: HttpStatus.notFound,
  [XPlaneServiceErrorCode.noSuchLeg]: HttpStatus.notFound,
  [XPlaneServiceErrorCode.badAnswer]: HttpStatus.unprocessable,
  [XPlaneServiceErrorCode.noSuchAirport]: HttpStatus.notFound,
  [XPlaneServiceErrorCode.noStart]: HttpStatus.unprocessable,
  [XPlaneServiceErrorCode.noAircraft]: HttpStatus.conflict,
  [XPlaneServiceErrorCode.activeFlight]: HttpStatus.conflict,
  [XPlaneServiceErrorCode.notInstalled]: HttpStatus.conflict,
};

function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  const status =
    error instanceof PluginInstallError
      ? InstallStatus[error.code]
      : error instanceof PluginCommandError
        ? CommandStatus[error.code]
        : error instanceof XPlaneServiceError
          ? ServiceStatus[error.code]
          : undefined;
  if (status === undefined) throw error;
  const { code, message } = error as { code: string; message: string };
  return reply.code(status).send({ error: message, code });
}

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export function registerXPlaneRoutes(app: HttpApp, xplane: XPlaneService): void {
  const handle =
    <T>(schema: z.ZodType<T>, work: (input: T) => Promise<unknown>) =>
    async (request: { body: unknown }, reply: FastifyReply) => {
      const input = schema.safeParse(request.body);
      if (!input.success) {
        return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
      }
      try {
        return await work(input.data);
      } catch (error) {
        return sendError(reply, error);
      }
    };

  app.post(
    ApiPath.xplanePluginInstall,
    handle(InstallBody, async () => (await xplane.installPlugin()).status),
  );
  app.post(
    ApiPath.xplaneFindAirports,
    handle(FindAirportsBody, (input) => xplane.findAirports(input.idents)),
  );
  app.post(
    ApiPath.xplaneLoadLeg,
    handle(LoadLegBody, (input) => xplane.loadLeg(input.tourId, input.leg)),
  );
  app.post(
    ApiPath.xplaneLegStarts,
    handle(LoadLegBody, (input) => xplane.legStarts(input.tourId, input.leg)),
  );
  app.post(
    ApiPath.xplaneFlyLeg,
    handle(FlyLegBody, (input) => xplane.flyLeg(input)),
  );
}
