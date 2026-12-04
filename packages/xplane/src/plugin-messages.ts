/**
 * Shapes of the messages on the plugin link, validated with Zod at the
 * server's edge: the plugin runs inside another program, so its messages are
 * external data like any file (plan, section 15).
 */
import { z } from 'zod';
import { PluginMessageType, SimEventKind } from './plugin-protocol.constants';
import { TelemetryDataRefs, type TelemetryField } from './dataref-registry';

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
  Object.keys(TelemetryDataRefs).map((field) => [field, z.number()]),
) as Record<TelemetryField, z.ZodNumber>;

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

/** Every message the plugin may send after its hello. */
export const PluginToServerMessageSchema = z.discriminatedUnion('type', [
  TelemetryMessageSchema,
  SimEventMessageSchema,
]);
export type PluginToServerMessage = z.infer<typeof PluginToServerMessageSchema>;

export interface WelcomeMessage {
  readonly type: typeof PluginMessageType.welcome;
  readonly protocol: number;
}

export interface RejectedMessage {
  readonly type: typeof PluginMessageType.rejected;
  readonly reason: string;
}
