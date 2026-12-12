/**
 * The tour endpoints (M5): the library, editing, FMS export and `.xtour`
 * packages, over the application API. Bodies are checked with the API's
 * schemas; API errors become HTTP statuses with the API's message.
 */
import type { FastifyInstance, FastifyReply, RawServerDefault } from 'fastify';
import { z } from 'zod';
import {
  ApiError,
  ApiErrorCode,
  CopyTourInput,
  CreateGrandTourInput,
  GrandTourIdInput,
  AddEventInput,
  EventIdInput,
  PlanFlyInInput,
  SearchAirlinesInput,
  AirlineNetworkInput,
  AirlineTourInput,
  RefreshAirlinesInput,
  ImportSchedulesInput,
  GrandTourRequestInput,
  ReplanGrandTourInput,
  AddToSeriesInput,
  ApplySeriesRulesInput,
  PlanIfrRoutesInput,
  CyclingTourInput,
  CreateSeriesInput,
  MoreSeriesInput,
  PreviewSeriesInput,
  SeriesIdInput,
  ReverseTourInput,
  FindTourPictureInput,
  EditTourInput,
  ImportLnmplnInput,
  ImportPlanFolderInput,
  PreviewPlanFolderInput,
  LegInput,
  ListToursInput,
  GrandPackageLimit,
  PackageError,
  PackageErrorCode,
  PackageLimit,
  SaveTourInput,
  ComposeHybridInput,
  SaveHybridTourInput,
  TourIdInput,
  UpdateTourInput,
  type TourApi,
  SaveAircraftProfileInput,
  PlanFerryInput,
  SaveFerryInput,
  ImportLnmPerfInput,
  AircraftProfileIdInput,
  MarkBadgesSeenInput,
  ImportTimetableInput,
} from '@xtour/api';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiPath, CoverFormat, CoverMediaType, PlanFileMaxBytes } from '@xtour/core';
import type { Logger } from '../logging';
import { HttpStatus } from '../server.constants';

const PackageMediaTypes = ['application/octet-stream', 'application/zip'];
const PackageMediaType = 'application/zip';
/** A cover arrives as raw bytes; its type is told from the bytes, not from this. */
const CoverUploadTypes = Object.values(CoverMediaType);

const ApiErrorStatus: Readonly<Record<ApiErrorCode, number>> = {
  [ApiErrorCode.notFound]: HttpStatus.notFound,
  [ApiErrorCode.noSuchTour]: HttpStatus.notFound,
  [ApiErrorCode.notUsable]: HttpStatus.unprocessable,
  [ApiErrorCode.noSuchCandidate]: HttpStatus.unprocessable,
  [ApiErrorCode.badEdit]: HttpStatus.unprocessable,
  [ApiErrorCode.noFmsFolder]: HttpStatus.conflict,
  [ApiErrorCode.noTourStore]: HttpStatus.serviceUnavailable,
  [ApiErrorCode.badCover]: HttpStatus.unprocessable,
  [ApiErrorCode.noCover]: HttpStatus.notFound,
  [ApiErrorCode.badPlan]: HttpStatus.unprocessable,
  [ApiErrorCode.noSuchLeg]: HttpStatus.notFound,
  [ApiErrorCode.noLittleNavmap]: HttpStatus.conflict,
  [ApiErrorCode.badGrandTour]: HttpStatus.unprocessable,
  [ApiErrorCode.noSuchGrandTour]: HttpStatus.notFound,
  [ApiErrorCode.badEvent]: HttpStatus.unprocessable,
  [ApiErrorCode.noAirlineData]: HttpStatus.serviceUnavailable,
  [ApiErrorCode.noAirlineRoutes]: HttpStatus.notFound,
  [ApiErrorCode.badSeries]: HttpStatus.unprocessable,
  [ApiErrorCode.noSuchSeries]: HttpStatus.notFound,
  [ApiErrorCode.noNavdata]: HttpStatus.conflict,
  [ApiErrorCode.badHybrid]: HttpStatus.unprocessable,
  [ApiErrorCode.badPerformance]: HttpStatus.unprocessable,
  [ApiErrorCode.noSchedules]: HttpStatus.unprocessable,
};

/** Little Navmap plans arrive as JSON text, up to a full tour of them. */
/** Plan files one upload may carry; a long tour comes in several. */
const PlansPerUpload = 60;
const PlansBodyLimit = PlanFileMaxBytes * PlansPerUpload;

/** Query strings carry text: "true" and "false" become booleans. */
const EventsQuery = z.object({
  all: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(false),
});

const ListQuery = ListToursInput.extend({
  favorite: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ApiError) {
    return reply.code(ApiErrorStatus[error.code]).send({ error: error.message, code: error.code });
  }
  if (error instanceof PackageError) {
    const status =
      error.code === PackageErrorCode.tooLarge ? HttpStatus.payloadTooLarge : HttpStatus.badRequest;
    return reply.code(status).send({ error: error.message, code: error.code });
  }
  throw error;
}

type HttpApp = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse<IncomingMessage>,
  Logger
>;

export function registerTourRoutes(app: HttpApp, api: TourApi): void {
  // A package arrives as the raw bytes of the file.
  app.addContentTypeParser(
    PackageMediaTypes,
    { parseAs: 'buffer', bodyLimit: PackageLimit.maxPackageBytes },
    (_request, body, done) => done(null, body),
  );
  app.addContentTypeParser(
    CoverUploadTypes,
    { parseAs: 'buffer', bodyLimit: CoverFormat.maxBytes },
    (_request, body, done) => done(null, body),
  );

  const handle =
    <T>(
      schema: z.ZodType<T>,
      read: (request: { params: unknown; body: unknown; query: unknown }) => unknown,
      work: (input: T) => Promise<unknown>,
    ) =>
    async (request: { params: unknown; body: unknown; query: unknown }, reply: FastifyReply) => {
      const input = schema.safeParse(read(request));
      if (!input.success) {
        return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
      }
      try {
        return await work(input.data);
      } catch (error) {
        return sendError(reply, error);
      }
    };
  const withId = (request: { params: unknown; body: unknown }) => ({
    ...(request.body as object | undefined),
    ...(request.params as object),
  });

  app.get(
    ApiPath.tours,
    handle(
      ListQuery,
      (request) => request.query,
      (input) => api.listTours(input),
    ),
  );
  app.post(
    ApiPath.tours,
    handle(
      SaveTourInput,
      (request) => request.body,
      (input) => api.saveTour(input),
    ),
  );
  app.post(
    ApiPath.generatorHybrid,
    handle(
      ComposeHybridInput,
      (request) => request.body,
      async (input) => api.composeHybrid(input),
    ),
  );
  app.post(
    ApiPath.tourHybrid,
    handle(
      SaveHybridTourInput,
      (request) => request.body,
      (input) => api.saveHybridTour(input),
    ),
  );
  app.get(
    ApiPath.tour,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.getTour(input),
    ),
  );
  app.patch(
    ApiPath.tour,
    handle(UpdateTourInput, withId, (input) => api.updateTour(input)),
  );
  app.delete(
    ApiPath.tour,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.removeTour(input),
    ),
  );
  app.post(
    ApiPath.tourEdits,
    handle(EditTourInput, withId, (input) => api.editTour(input)),
  );
  app.post(
    ApiPath.tourPicture,
    handle(FindTourPictureInput, withId, (input) => api.findTourPicture(input)),
  );
  app.post(
    ApiPath.tourCopy,
    handle(CopyTourInput, withId, (input) => api.copyTour(input)),
  );
  app.post(
    ApiPath.tourReverse,
    handle(ReverseTourInput, withId, (input) => api.reverseTour(input)),
  );
  app.post(
    ApiPath.tourFms,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.exportFms(input),
    ),
  );

  app.post(
    ApiPath.tourLnmpln,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.exportLnmpln(input),
    ),
  );
  app.post(
    ApiPath.tourIfr,
    handle(PlanIfrRoutesInput, withId, (input) => api.planIfrRoutes(input)),
  );
  app.delete(
    ApiPath.tourIfr,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.clearIfrRoutes(input),
    ),
  );
  app.post(
    ApiPath.tourLegLittleNavmap,
    handle(
      LegInput,
      (request) => {
        const params = request.params as { id?: string; leg?: string };
        return { id: params.id, leg: Number(params.leg) };
      },
      (input) => api.openLegInLittleNavmap(input),
    ),
  );
  app.get(
    ApiPath.tourLegIvao,
    handle(
      LegInput,
      (request) => {
        const params = request.params as { id?: string; leg?: string };
        return { id: params.id, leg: Number(params.leg) };
      },
      (input) => api.ivaoFlightPlan(input),
    ),
  );
  app.post(
    ApiPath.tourImportLnmpln,
    { bodyLimit: PlansBodyLimit },
    handle(
      ImportLnmplnInput,
      (request) => request.body,
      (input) => api.importLnmpln(input),
    ),
  );

  app.get(ApiPath.cyclingEditions, async () => api.listCyclingEditions());
  app.post(
    ApiPath.cyclingPreview,
    handle(
      CyclingTourInput,
      (request) => request.body,
      async (input) => api.previewCyclingTour(input),
    ),
  );
  app.post(
    ApiPath.cyclingTours,
    handle(
      CyclingTourInput,
      (request) => request.body,
      (input) => api.createCyclingTour(input),
    ),
  );
  app.post(
    ApiPath.cyclingWeeks,
    handle(
      CyclingTourInput,
      (request) => request.body,
      (input) => api.createCyclingWeeks(input),
    ),
  );
  app.post(
    ApiPath.planFolderPreview,
    { bodyLimit: PlansBodyLimit },
    handle(
      PreviewPlanFolderInput,
      (request) => request.body,
      (input) => api.previewPlanFolder(input),
    ),
  );
  app.post(
    ApiPath.planFolderImport,
    { bodyLimit: PlansBodyLimit },
    handle(
      ImportPlanFolderInput,
      (request) => request.body,
      (input) => api.importPlanFolder(input),
    ),
  );

  // Grand tours (plan, section 3.10).
  app.get(
    ApiPath.eventCatalog,
    handle(
      EventsQuery,
      (request) => request.query,
      (input) => api.listEvents(input.all),
    ),
  );
  app.post(
    ApiPath.eventCatalog,
    handle(
      AddEventInput,
      (request) => request.body,
      (input) => api.addEvent(input),
    ),
  );
  app.delete(
    ApiPath.eventCatalogOne,
    handle(
      EventIdInput,
      (request) => request.params,
      (input) => api.removeEvent(input),
    ),
  );
  app.post(
    ApiPath.flyIn,
    handle(
      PlanFlyInInput,
      (request) => request.body,
      (input) => api.planFlyIn(input),
    ),
  );
  app.get(
    ApiPath.airlines,
    handle(
      SearchAirlinesInput,
      (request) => request.query,
      (input) => api.searchAirlines(input),
    ),
  );
  app.post(
    ApiPath.airlinesRefresh,
    handle(
      RefreshAirlinesInput,
      (request) => request.body ?? {},
      (input) => api.refreshAirlines(input),
    ),
  );
  app.post(
    ApiPath.airlineSchedules,
    handle(
      ImportSchedulesInput,
      (request) => request.body,
      (input) => api.importSchedules(input),
    ),
  );
  app.post(
    ApiPath.airlineNetwork,
    handle(
      AirlineNetworkInput,
      (request) => request.body,
      (input) => api.airlineNetwork(input),
    ),
  );
  app.post(
    ApiPath.airlineTourPreview,
    handle(
      AirlineTourInput,
      (request) => request.body,
      (input) => api.previewAirlineTour(input),
    ),
  );
  app.post(
    ApiPath.airlineTour,
    handle(
      AirlineTourInput,
      (request) => request.body,
      (input) => api.createAirlineTour(input),
    ),
  );
  app.get(ApiPath.grandTours, async () => api.listGrandTours());
  // Timetables read from pictures (plan, section 22.1).
  app.get(ApiPath.timetables, async () => api.listTimetables());
  app.post(
    ApiPath.timetables,
    handle(
      ImportTimetableInput.extend({ save: z.boolean().default(false) }),
      (request) => request.body,
      (input) => api.importTimetable(input),
    ),
  );
  app.get(
    ApiPath.timetable,
    handle(
      z.object({ id: z.uuid() }),
      (request) => request.params,
      (input) => api.getTimetable(input),
    ),
  );
  // Aircraft performance profiles for ferry flights (Phase 9).
  app.get(ApiPath.aircraftProfiles, async () => api.listAircraftProfiles());
  app.get(ApiPath.awards, async () => api.listAwards());
  app.get(ApiPath.badges, async () => api.listBadges());
  app.post(
    ApiPath.badgesSeen,
    handle(
      MarkBadgesSeenInput,
      (request) => request.body,
      (input) => api.markBadgesSeen(input),
    ),
  );
  app.get(
    ApiPath.aircraftProfileTourFit,
    handle(
      AircraftProfileIdInput,
      (request) => request.params,
      (input) => api.toursForAircraft(input),
    ),
  );
  app.post(
    ApiPath.aircraftProfiles,
    handle(
      SaveAircraftProfileInput,
      (request) => request.body,
      (input) => api.saveAircraftProfile(input),
    ),
  );
  app.post(
    ApiPath.aircraftProfileImport,
    handle(
      ImportLnmPerfInput,
      (request) => request.body,
      (input) => api.importLnmPerf(input),
    ),
  );
  app.post(
    ApiPath.ferrySave,
    handle(
      SaveFerryInput,
      (request) => request.body,
      (input) => api.saveFerry(input),
    ),
  );
  app.post(
    ApiPath.ferryPlan,
    handle(
      PlanFerryInput,
      (request) => request.body,
      (input) => api.planFerry(input),
    ),
  );
  app.delete(
    ApiPath.aircraftProfile,
    handle(
      AircraftProfileIdInput,
      (request) => request.params,
      (input) => api.removeAircraftProfile(input),
    ),
  );
  app.post(
    ApiPath.grandTourPreview,
    handle(
      GrandTourRequestInput,
      (request) => request.body,
      (input) => api.previewGrandTour(input),
    ),
  );
  app.post(
    ApiPath.grandTours,
    handle(
      CreateGrandTourInput,
      (request) => request.body,
      (input) => api.createGrandTour(input),
    ),
  );
  app.get(
    ApiPath.grandTour,
    handle(
      GrandTourIdInput,
      (request) => request.params,
      (input) => api.getGrandTour(input),
    ),
  );
  app.post(
    ApiPath.grandTourReplan,
    handle(ReplanGrandTourInput, withId, (input) => api.replanGrandTour(input)),
  );
  app.delete(
    ApiPath.grandTour,
    handle(
      GrandTourIdInput,
      (request) => request.params,
      (input) => api.removeGrandTour(input),
    ),
  );

  // Tour series (plan, section 13).
  app.get(ApiPath.series, async () => api.listSeries());
  app.post(
    ApiPath.seriesPreview,
    handle(
      PreviewSeriesInput,
      (request) => request.body,
      (input) => api.previewSeries(input),
    ),
  );
  app.post(
    ApiPath.series,
    handle(
      CreateSeriesInput,
      (request) => request.body,
      (input) => api.createSeries(input),
    ),
  );
  app.get(
    ApiPath.seriesOne,
    handle(
      SeriesIdInput,
      (request) => request.params,
      (input) => api.getSeries(input),
    ),
  );
  app.post(
    ApiPath.seriesMore,
    handle(MoreSeriesInput, withId, (input) => api.moreSeries(input)),
  );
  app.post(
    ApiPath.seriesAdd,
    handle(AddToSeriesInput, withId, (input) => api.addToSeries(input)),
  );
  app.post(
    ApiPath.seriesRules,
    handle(ApplySeriesRulesInput, withId, (input) => api.applySeriesRules(input)),
  );
  app.delete(
    ApiPath.seriesOne,
    handle(
      SeriesIdInput,
      (request) => request.params,
      (input) => api.removeSeries(input),
    ),
  );

  app.get(
    ApiPath.tourCheck,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.checkTour(input),
    ),
  );

  app.get(ApiPath.seriesPackage, async (request, reply) => {
    const input = SeriesIdInput.safeParse(request.params);
    if (!input.success)
      return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
    try {
      const { name, bytes } = await api.exportSeriesPackage(input.data);
      return reply
        .type(PackageMediaType)
        .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
        .send(Buffer.from(bytes));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get(ApiPath.tourPackage, async (request, reply) => {
    const input = TourIdInput.safeParse(request.params);
    if (!input.success)
      return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
    try {
      const { name, bytes } = await api.exportPackage(input.data);
      return reply
        .type(PackageMediaType)
        .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
        .send(Buffer.from(bytes));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.get(ApiPath.tourCover, async (request, reply) => {
    const input = TourIdInput.safeParse(request.params);
    if (!input.success)
      return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
    try {
      const { mediaType, bytes } = await api.readCover(input.data);
      // The address carries the version: a new image gets a new address.
      return reply
        .type(mediaType)
        .header('x-content-type-options', 'nosniff')
        .header('cache-control', 'private, max-age=31536000, immutable')
        .send(Buffer.from(bytes));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.put(ApiPath.tourCover, async (request, reply) => {
    const input = TourIdInput.safeParse(request.params);
    if (!input.success)
      return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
    if (!Buffer.isBuffer(request.body)) {
      return reply
        .code(HttpStatus.badRequest)
        .send({ error: `Send the image as ${CoverUploadTypes.join(', ')}.` });
    }
    try {
      return await api.setCover({ ...input.data, bytes: new Uint8Array(request.body) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.delete(
    ApiPath.tourCover,
    handle(
      TourIdInput,
      (request) => request.params,
      (input) => api.removeCover(input),
    ),
  );

  app.get(ApiPath.grandTourPackage, async (request, reply) => {
    const input = GrandTourIdInput.safeParse(request.params);
    if (!input.success)
      return reply.code(HttpStatus.badRequest).send({ error: input.error.issues });
    try {
      const { name, bytes } = await api.exportGrandTourPackage(input.data);
      return reply
        .type(PackageMediaType)
        .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
        .send(Buffer.from(bytes));
    } catch (error) {
      return sendError(reply, error);
    }
  });

  app.post(
    ApiPath.grandTourImport,
    { bodyLimit: GrandPackageLimit.maxPackageBytes },
    async (request, reply) => {
      if (!Buffer.isBuffer(request.body)) {
        return reply
          .code(HttpStatus.badRequest)
          .send({ error: `Send the .xtour file as ${PackageMediaType}.` });
      }
      try {
        return await api.importGrandTourPackage(new Uint8Array(request.body));
      } catch (error) {
        return sendError(reply, error);
      }
    },
  );

  app.post(ApiPath.tourImport, async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) {
      return reply
        .code(HttpStatus.badRequest)
        .send({ error: `Send the .xtour file as ${PackageMediaType}.` });
    }
    try {
      return await api.importPackage(new Uint8Array(request.body));
    } catch (error) {
      return sendError(reply, error);
    }
  });
}
