/**
 * What the application does with X-Plane (M6): install or update the plugin,
 * ask the simulator which airports its navigation data knows, and load a
 * tour leg's flight plan into the aircraft's FMS/GPS; start a new flight at a
 * leg's departure (M8). The transport is the plugin link; the status the UI
 * shows comes from the tracker.
 */
import {
  type AirportDetail,
  FlightTimeKind,
  RecorderState,
  defaultStart,
  initFlightOutcome,
  initFlightSpec,
  legFms,
  type ActiveFlight,
  type AirportStarts,
  type IcaoCodeOf,
  type RecorderStatus,
  type FindAirportsResponse,
  type FlyLegRequest,
  type FlyLegResponse,
  type LegStartsResponse,
  type LoadLegResponse,
  type Tour,
  type TourStop,
  type XPlaneAircraft,
  type XPlaneLinkStatus,
} from '@xtour/core';
import {
  FindAirportsResultSchema,
  InitFlightResultSchema,
  InitFlightTimeoutMs,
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
  noSuchAirport: 'no-such-airport',
  noStart: 'no-start',
  noAircraft: 'no-aircraft',
  activeFlight: 'active-flight',
  /** X-Plane does not have the departure until its scenery is installed. */
  notInstalled: 'airport-not-installed',
} as const;
export type XPlaneServiceErrorCode =
  (typeof XPlaneServiceErrorCode)[keyof typeof XPlaneServiceErrorCode];

/** Telemetry fields read when the recorder is switched off (see the dataref registry). */
const TelemetryField = {
  onGround: 'onGroundAny',
  groundSpeed: 'groundSpeedMetersPerSecond',
} as const;

/** About 5 knots: faster than this on the ground is taxiing, not standing. */
const TaxiSpeedMetersPerSecond = 2.6;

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
    command(command: PluginCommand, timeoutMs?: number): Promise<unknown>;
  };
  readonly tours?: { get(id: string): Promise<Tour | undefined> };
  /** Ramps and runways of an airport, from the airport database. */
  readonly airportStarts?: (ident: string) => AirportStarts | undefined;
  /** An airport as the database has it: whether X-Plane has it, and its packs. */
  readonly airport?: (ident: string) => AirportDetail | undefined;
  /** The flight recorder: whether a flight is under way. */
  readonly recorder?: () => Pick<RecorderStatus, 'state' | 'current'>;
  /** An airport's ICAO code, for the FMS plan of a field without an ICAO ident. */
  readonly icaoOf?: IcaoCodeOf;
  /** The aircraft of the last recorded flight, when X-Plane reports none. */
  readonly lastAircraft?: () => Promise<XPlaneAircraft | null>;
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

  /**
   * Another X-Plane folder is in use (`writeConnectionFile` already writes
   * into it): the plugin's connection file and state are read there.
   */
  async useInstallation(installationPath: string | null): Promise<void> {
    const { tracker, installer } = this.options;
    const present = await this.options.writeConnectionFile();
    tracker.recordInstallation(installationPath, present);
    tracker.recordPlugin(present, await installer.state(present));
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
    const { from, to, leg } = await this.leg(tourId, legIndex);
    await this.options.link.command({
      command: PluginCommandKind.loadFlightPlan,
      fms: legFms(from, to, leg, this.options.now(), this.options.icaoOf),
    });
    return { from: from.ident, to: to.ident, ...this.missing(from, to) };
  }

  /** Where the leg's flight can start, the start chosen by default and the aircraft. */
  async legStarts(tourId: string, legIndex: number): Promise<LegStartsResponse> {
    const { from, to } = await this.leg(tourId, legIndex);
    this.requireInstalled(from);
    const starts = this.starts(from.ident);
    const aircraft = await this.aircraft();
    return {
      starts,
      suggested: defaultStart(starts, aircraft?.maxWeightKg ?? null) ?? null,
      aircraftPath: aircraft?.relativePath ?? null,
      activeFlight: this.activeFlight(),
      ...this.missing(to),
    };
  }

  /**
   * A flight under way in X-Plane: the recorder's taxi, flight or rollout,
   * else (recording switched off) the aircraft in the air or moving faster
   * than a walk. Parked, or X-Plane not connected: none.
   */
  activeFlight(): ActiveFlight | null {
    const status = this.status();
    if (!status.connected) return null;
    const recorder = this.options.recorder?.();
    if (recorder !== undefined && recorder.state !== RecorderState.idle) {
      return {
        state: recorder.state,
        departure: recorder.current?.departure ?? null,
        airborneSeconds: recorder.current?.airborneSeconds ?? null,
      };
    }
    const telemetry = status.lastTelemetry;
    if (telemetry === null) return null;
    if (telemetry[TelemetryField.onGround] === 0) {
      return { state: RecorderState.airborne, departure: null, airborneSeconds: null };
    }
    const speed = telemetry[TelemetryField.groundSpeed] ?? 0;
    return speed > TaxiSpeedMetersPerSecond
      ? { state: RecorderState.taxiOut, departure: null, airborneSeconds: null }
      : null;
  }

  /**
   * Starts a new flight at the leg's departure (XPLMInitFlight, X-Plane
   * 12.4+), then loads the leg into the FMS/GPS. X-Plane's refusals come
   * back as the outcome, not as an error, so the UI can say how to fix them.
   */
  async flyLeg(request: FlyLegRequest): Promise<FlyLegResponse> {
    const { from, to, leg } = await this.leg(request.tourId, request.leg);
    this.requireInstalled(from);
    if (request.replaceFlight !== true && this.activeFlight() !== null) {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.activeFlight,
        'A flight is under way in X-Plane: starting the leg would end it.',
      );
    }
    const aircraft = await this.aircraft();
    if (aircraft === null || aircraft.relativePath === '') {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.noAircraft,
        'Load an aircraft in X-Plane first: the new flight uses it.',
      );
    }
    const start = request.start ?? defaultStart(this.starts(from.ident), aircraft.maxWeightKg);
    if (start === undefined) {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.noStart,
        `${from.ident} has no ramp or runway to start from.`,
      );
    }
    const at = request.time === FlightTimeKind.planned ? new Date(leg.departAt) : null;
    const flight = initFlightSpec({
      aircraftPath: aircraft.relativePath,
      airport: from.ident,
      start,
      at,
    });
    const answer = InitFlightResultSchema.safeParse(
      await this.options.link.command(
        {
          command: PluginCommandKind.initFlight,
          flight: JSON.stringify(flight),
          fms: legFms(from, to, leg, this.options.now(), this.options.icaoOf),
        },
        InitFlightTimeoutMs,
      ),
    );
    if (!answer.success) {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.badAnswer,
        'The plugin answered something unexpected.',
      );
    }
    return {
      outcome: initFlightOutcome(answer.data.code),
      from: from.ident,
      to: to.ident,
      start,
      aircraftPath: aircraft.relativePath,
    };
  }

  private async leg(
    tourId: string,
    legIndex: number,
  ): Promise<{ from: TourStop; to: TourStop; leg: Tour['legs'][number] }> {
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
    return { from, to, leg };
  }

  /** Those of the stops that only a scenery folder has. */
  private missing(...stops: readonly TourStop[]): { readonly notInXPlane?: readonly string[] } {
    const missing = stops
      .map((stop) => stop.ident)
      .filter((ident) => this.options.airport?.(ident)?.notInXPlane === true);
    return missing.length === 0 ? {} : { notInXPlane: missing };
  }

  /** A flight cannot start at an airport X-Plane does not have: say what to install. */
  private requireInstalled(stop: TourStop): void {
    const airport = this.options.airport?.(stop.ident);
    if (airport?.notInXPlane !== true) return;
    const packs = airport.sceneryPacks.map((pack) => pack.packName).join(', ');
    throw new XPlaneServiceError(
      XPlaneServiceErrorCode.notInstalled,
      `X-Plane does not have ${stop.ident} yet: install its scenery first (${packs}).`,
    );
  }

  private starts(ident: string): AirportStarts {
    const starts = this.options.airportStarts?.(ident);
    if (starts === undefined) {
      throw new XPlaneServiceError(
        XPlaneServiceErrorCode.noSuchAirport,
        `${ident} is not in the airport database.`,
      );
    }
    return starts;
  }

  /** X-Plane's current aircraft, else the last recorded one. */
  private async aircraft(): Promise<XPlaneAircraft | null> {
    return this.status().aircraft ?? (await this.options.lastAircraft?.()) ?? null;
  }
}
