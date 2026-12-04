/**
 * What the application does with X-Plane (M6): install or update the plugin,
 * ask the simulator which airports its navigation data knows, and load a
 * tour leg's flight plan into the aircraft's FMS/GPS. The transport is the
 * plugin link; the status the UI shows comes from the tracker.
 */
import {
  legFms,
  type FindAirportsResponse,
  type LoadLegResponse,
  type Tour,
  type TourStop,
  type XPlaneLinkStatus,
} from '@xtour/core';
import {
  FindAirportsResultSchema,
  PluginCommandKind,
  type PluginCommand,
  type PluginManifest,
} from '@xtour/xplane';
import type { PluginInstaller } from './plugin-installer';
import type { XPlaneStatusTracker } from './xplane-integration';

export const XPlaneServiceErrorCode = {
  noSuchTour: 'no-such-tour',
  noSuchLeg: 'no-such-leg',
  badAnswer: 'bad-answer',
} as const;
export type XPlaneServiceErrorCode =
  (typeof XPlaneServiceErrorCode)[keyof typeof XPlaneServiceErrorCode];

export class XPlaneServiceError extends Error {
  constructor(
    readonly code: XPlaneServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'XPlaneServiceError';
  }
}

export interface XPlaneServiceOptions {
  readonly tracker: XPlaneStatusTracker;
  readonly installer: Pick<PluginInstaller, 'state' | 'install'>;
  readonly link: {
    readonly connectedPlugin: unknown;
    command(command: PluginCommand): Promise<unknown>;
  };
  readonly tours?: { get(id: string): Promise<Tour | undefined> };
  /** (Re)writes connection.json; resolves whether the plugin folder exists. */
  readonly writeConnectionFile: () => Promise<boolean>;
  /** The status changed: tell the UI. */
  readonly onChanged: () => void;
  readonly now: () => Date;
}

export class XPlaneService {
  constructor(private readonly options: XPlaneServiceOptions) {}

  status(): XPlaneLinkStatus {
    return this.options.tracker.status();
  }

  /** Reads which plugin is installed and which one the application carries. */
  async refreshPluginState(): Promise<void> {
    const { tracker, installer } = this.options;
    const installed = tracker.isPluginInstalled;
    tracker.recordPlugin(installed, await installer.state(installed));
    this.options.onChanged();
  }

  /** Installs or updates the plugin; the user has confirmed. */
  async installPlugin(): Promise<{ status: XPlaneLinkStatus; installed: PluginManifest }> {
    const { tracker, installer, link } = this.options;
    const installed = await installer.install(link.connectedPlugin !== undefined);
    const present = await this.options.writeConnectionFile();
    tracker.recordPlugin(present, await installer.state(present));
    this.options.onChanged();
    return { status: tracker.status(), installed };
  }

  /** Which idents X-Plane knows as airports (from its own navigation data). */
  async findAirports(idents: readonly string[]): Promise<FindAirportsResponse> {
    const wanted = [...new Set(idents.map((ident) => ident.trim().toUpperCase()))];
    const answer = FindAirportsResultSchema.safeParse(
      await this.options.link.command({ command: PluginCommandKind.findAirports, idents: wanted }),
    );
    if (!answer.success) {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.badAnswer,
        'The plugin answered something unexpected.',
      );
    }
    const found = new Set(answer.data.found);
    return {
      found: wanted.filter((ident) => found.has(ident)),
      missing: wanted.filter((ident) => !found.has(ident)),
    };
  }

  /** Loads one leg of a tour (0-based) into the pilot's FMS/GPS. */
  async loadLeg(tourId: string, legIndex: number): Promise<LoadLegResponse> {
    const tour = await this.options.tours?.get(tourId);
    if (tour === undefined) {
      throw new XPlaneServiceError(XPlaneServiceErrorCode.noSuchTour, 'No such tour.');
    }
    const leg = tour.legs[legIndex];
    const from = tour.stops[legIndex] as TourStop | undefined;
    const to = tour.stops[legIndex + 1] as TourStop | undefined;
    if (leg === undefined || from === undefined || to === undefined) {
      throw new XPlaneServiceError(XPlaneServiceErrorCode.noSuchLeg, 'The tour has no such leg.');
    }
    await this.options.link.command({
      command: PluginCommandKind.loadFlightPlan,
      fms: legFms(from, to, leg, this.options.now()),
    });
    return { from: from.ident, to: to.ident };
  }
}
