/**
 * The flying endpoints (M7): the recorder (status, on/off), the tour being
 * flown, recorded flights, and self-reported legs.
 */
import type { FastifyInstance, FastifyReply, RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { ApiPath } from '@xtour/core';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';
import {
  FlightServiceError,
  FlightServiceErrorCode,
  type FlightService,
} from '../flight/flight-service';

const MaxFlightsListed = 500;

const EnabledBody = z.object({ enabled: z.boolean() });
const ActiveTourBody = z.object({
  tourId: z.uuid().nullable(),
  /** Flown by its author as a test: results apart from the progress. */
  testFly: z.boolean().optional(),
});
const FlightParams = z.object({ id: z.uuid() });
const FlightsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(MaxFlightsListed).optional(),
});
const SelfReportParams = z.object({ id: z.uuid(), leg: z.coerce.number().int().min(0) });

const ErrorStatus: Readonly<Record<FlightServiceErrorCode, number>> = {
  [FlightServiceErrorCode.noSuchTour]: HttpStatus.notFound,
  [FlightServiceErrorCode.noSuchLeg]: HttpStatus.notFound,
  [FlightServiceErrorCode.noSuchFlight]: HttpStatus.notFound,
};

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

interface RequestParts {
  readonly params: unknown;
  readonly body: unknown;
  readonly query: unknown;
}

export function registerFlightRoutes(app: HttpApp, flights: FlightService): void {
  const handle =
    <T>(
      schema: z.ZodType<T>,
      read: (request: RequestParts) => unknown,
      work: (input: T) => Promise<unknown>,
    ) =>
    async (request: RequestParts, reply: FastifyReply) => {
      const input = schema.safeParse(read(request));
      if (!input.success) {
        return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
      }
      try {
        return await work(input.data);
      } catch (error) {
        if (!(error instanceof FlightServiceError)) throw error;
        return reply.code(ErrorStatus[error.code]).send({ error: error.message, code: error.code });
      }
    };

  app.get(ApiPath.recorder, async () => flights.status());
  app.put(
    ApiPath.recorder,
    handle(
      EnabledBody,
      (request) => request.body,
      async (input) => flights.setEnabled(input.enabled),
    ),
  );
  app.put(
    ApiPath.recorderActiveTour,
    handle(
      ActiveTourBody,
      (request) => request.body,
      (input) => flights.setActiveTour(input.tourId, input.testFly ?? false),
    ),
  );
  app.get(
    ApiPath.flights,
    handle(
      FlightsQuery,
      (request) => request.query,
      (input) => flights.listFlights(input.limit),
    ),
  );
  app.get(
    ApiPath.flight,
    handle(
      FlightParams,
      (request) => request.params,
      (input) => flights.flight(input.id),
    ),
  );
  app.get(ApiPath.pilotHistory, async () => flights.pilotHistory());
  app.get(ApiPath.pilotLogbook, async () => flights.logbook());
  app.post(
    ApiPath.tourLegSelfReport,
    handle(
      SelfReportParams,
      (request) => request.params,
      async (input) => ({ tour: await flights.selfReport(input.id, input.leg) }),
    ),
  );
  app.delete(
    ApiPath.tourTestFlight,
    handle(
      FlightParams,
      (request) => request.params,
      async (input) => ({ tour: await flights.clearTestFlight(input.id) }),
    ),
  );
}
