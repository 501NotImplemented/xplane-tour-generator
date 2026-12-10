/**
 * Shapes of the messages on the plugin link, validated with Zod at the
 * server's edge: the plugin runs inside another program, so its messages are
 * external data like any file (plan, section 15).
 */
import { z } from 'zod';
import {
  type CompanionLineStyle,
  MaxFindAirportsIdents,
  MaxFlightDescriptionBytes,
  MaxFlightPlanBytes,
  PluginCommandKind,
  PluginMessageType,
  SimEventKind,
} from './plugin-protocol.constants';
import {
  TelemetryDataRefs,
  type OptionalTelemetryField,
  type TelemetryField,
} from './dataref-registry';

/** Strings from the simulator: trimmed of padding, bounded. */
const MaxSimTextLength = 512;
const simText = z.string().max(MaxSimTextLength);

export const HelloMessageSchema = z.object({
  type: z.literal(PluginMessageType.hello),
  protocol: z.number().int(),
  token: z.string(),
  pluginVersion: z.string(),
  /** X-Plane version as XPLMGetVersions reports it, e.g. 12441 for 12.4.4 release 1. */
  xplaneVersion: z.number().int(),
  /** SDK level, e.g. 430. */
  xplmVersion: z.number().int(),
});
export type HelloMessage = z.infer<typeof HelloMessageSchema>;

const telemetryFields = Object.fromEntries(
  Object.entries(TelemetryDataRefs).map(([field, definition]) => [
    field,
    'optional' in definition ? z.number().optional() : z.number(),
  ]),
) as Record<Exclude<TelemetryField, OptionalTelemetryField>, z.ZodNumber> &
  Record<OptionalTelemetryField, z.ZodOptional<z.ZodNumber>>;

export const TelemetryMessageSchema = z.object({
  type: z.literal(PluginMessageType.telemetry),
  /** Seconds since the plugin started, from the simulator's elapsed time. */
  simTimeSeconds: z.number(),
  ...telemetryFields,
});
export type TelemetryMessage = z.infer<typeof TelemetryMessageSchema>;

export const SimEventMessageSchema = z.object({
  type: z.literal(PluginMessageType.simEvent),
  event: z.enum(Object.values(SimEventKind) as [SimEventKind, ...SimEventKind[]]),
  /** Aircraft index for plane messages (0 is the user's aircraft). */
  index: z.number().int().optional(),
});
export type SimEventMessage = z.infer<typeof SimEventMessageSchema>;

/** The user's aircraft (see AircraftDataRefs). Empty strings when the author left them out. */
export const AircraftMessageSchema = z.object({
  type: z.literal(PluginMessageType.aircraft),
  icao: simText,
  tailNumber: simText,
  /** Path of the .acf file relative to the X-Plane folder. */
  relativePath: simText,
  maxWeightKg: z.number(),
  /** Absent from an older plugin. */
  engines: z.number().int().optional(),
  retractableGear: z.number().int().optional(),
});
export type AircraftMessage = z.infer<typeof AircraftMessageSchema>;

export const CommandResultMessageSchema = z.object({
  type: z.literal(PluginMessageType.commandResult),
  id: z.number().int(),
  ok: z.boolean(),
  /** Why the command failed, when ok is false. */
  error: simText.optional(),
  /** Command-specific: find-airports → { found: string[] }. */
  result: z.unknown().optional(),
});
export type CommandResultMessage = z.infer<typeof CommandResultMessageSchema>;

export const CompanionRequestMessageSchema = z.object({
  type: z.literal(PluginMessageType.companionRequest),
});

/** Every message the plugin may send after its hello. */
export const PluginToServerMessageSchema = z.discriminatedUnion('type', [
  CompanionRequestMessageSchema,
  TelemetryMessageSchema,
  SimEventMessageSchema,
  AircraftMessageSchema,
  CommandResultMessageSchema,
]);
export type PluginToServerMessage = z.infer<typeof PluginToServerMessageSchema>;

export interface WelcomeMessage {
  readonly type: typeof PluginMessageType.welcome;
  readonly protocol: number;
}

/** server → plugin: what the companion window shows. */
export interface CompanionMessage {
  readonly type: typeof PluginMessageType.companion;
  readonly title: string;
  readonly lines: readonly { readonly text: string; readonly style: CompanionLineStyle }[];
}

export interface RejectedMessage {
  readonly type: typeof PluginMessageType.rejected;
  readonly reason: string;
}

/** server → plugin: commands. The server assigns `id`; the result repeats it. */
export type PluginCommand =
  | {
      readonly command: typeof PluginCommandKind.findAirports;
      readonly idents: readonly string[];
    }
  | {
      readonly command: typeof PluginCommandKind.loadFlightPlan;
      /** FMS v11 text, as `legFms` writes it. */
      readonly fms: string;
    }
  | {
      readonly command: typeof PluginCommandKind.initFlight;
      /** The JSON text XPLMInitFlight takes (initFlightSpec). */
      readonly flight: string;
      /** Loaded into the FMS/GPS once the new flight has started. */
      readonly fms: string;
    };

export type CommandMessage = PluginCommand & {
  readonly type: typeof PluginMessageType.command;
  readonly id: number;
};

/** Checks a command before it is sent; returns a problem, or undefined. */
export function commandProblem(command: PluginCommand): string | undefined {
  switch (command.command) {
    case PluginCommandKind.findAirports:
      if (command.idents.length === 0) return 'no idents';
      if (command.idents.length > MaxFindAirportsIdents) return 'too many idents';
      return command.idents.every((ident) => /^[A-Za-z0-9-]{1,8}$/.test(ident))
        ? undefined
        : 'not an airport ident';
    case PluginCommandKind.loadFlightPlan:
      return byteLength(command.fms) > MaxFlightPlanBytes ? 'flight plan too long' : undefined;
    case PluginCommandKind.initFlight:
      if (byteLength(command.flight) > MaxFlightDescriptionBytes) return 'flight too long';
      return byteLength(command.fms) > MaxFlightPlanBytes ? 'flight plan too long' : undefined;
  }
}

export const FindAirportsResultSchema = z.object({
  found: z.array(simText).max(MaxFindAirportsIdents),
});
export type FindAirportsResult = z.infer<typeof FindAirportsResultSchema>;

/** init-flight → { code }: XPLMInitResult, 0 for success. */
export const InitFlightResultSchema = z.object({ code: z.number().int() });
export type InitFlightResult = z.infer<typeof InitFlightResultSchema>;

function byteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}
