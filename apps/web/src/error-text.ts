/**
 * What went wrong, in the UI language: the server's error codes have their
 * own texts; anything else keeps the server's (English) words.
 */
import type { TFunction } from 'i18next';
import { CommonKey } from '@xtour/core';
import { ApiRequestError } from './api-client';

const ErrorKeys: Readonly<Record<string, CommonKey>> = {
  'not-connected': CommonKey.errorNotConnected,
  timeout: CommonKey.errorTimeout,
  disconnected: CommonKey.errorDisconnected,
  failed: CommonKey.errorFailed,
  'bad-answer': CommonKey.errorBadAnswer,
  'no-xplane': CommonKey.errorNoXPlane,
  'no-bundle': CommonKey.errorNoBundle,
  'xplane-running': CommonKey.errorXPlaneRunning,
  locked: CommonKey.errorLocked,
  'no-aircraft': CommonKey.errorNoAircraft,
  'active-flight': CommonKey.errorActiveFlight,
  'no-start': CommonKey.errorNoStart,
  'no-such-airport': CommonKey.errorNoSuchAirport,
  'not-found': CommonKey.errorNoSuchAirport,
  'no-such-tour': CommonKey.errorNoSuchTour,
  'no-fms-folder': CommonKey.errorNoFmsFolder,
  'too-large': CommonKey.errorTooLarge,
  'not-zip': CommonKey.errorNotZip,
  'unsafe-path': CommonKey.errorUnsafePath,
  'forbidden-file': CommonKey.errorForbiddenFile,
  'missing-file': CommonKey.errorMissingFile,
  'bad-manifest': CommonKey.errorBadManifest,
  checksum: CommonKey.errorChecksum,
  installed: CommonKey.catalogInstalledError,
  'not-followed': CommonKey.catalogNotFollowedError,
  'bad-tour': CommonKey.errorBadTour,
  'bad-series': CommonKey.errorBadSeries,
  'no-navdata': CommonKey.errorNoNavdata,
  'no-airline-routes': CommonKey.errorNoAirlineRoutes,
  'no-schedules': CommonKey.errorNoSchedules,
  'airport-not-installed': CommonKey.errorAirportNotInstalled,
  'not-a-folder': CommonKey.errorNotAFolder,
  'folder-already-chosen': CommonKey.errorFolderAlreadyChosen,
  'unknown-folder': CommonKey.errorUnknownFolder,
};

export function errorText(failure: unknown, t: TFunction): string {
  if (failure instanceof ApiRequestError && failure.code !== undefined) {
    const key = ErrorKeys[failure.code];
    if (key !== undefined) return t(key);
  }
  return failure instanceof Error ? failure.message : String(failure);
}
