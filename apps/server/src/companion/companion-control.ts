/**
 * Turning the companion on and off from the app (plan, section 22.1,
 * item 2): the setting is saved, the listener started or stopped, and a
 * new pairing code made when it comes on. The addresses shown are the
 * machine's IPv4 addresses on the home network.
 */
import { networkInterfaces } from 'node:os';
import type { CompanionPairing, PairingCode } from './companion-pairing';
import type { CompanionServer } from './companion-server';

export interface CompanionStatus {
  readonly enabled: boolean;
  readonly running: boolean;
  readonly port: number;
  /** Where the tablet opens the page. */
  readonly urls: readonly string[];
  readonly code: PairingCode | null;
  readonly devices: number;
  /** Why the listener did not start (the port taken…). */
  readonly error: string | null;
}

export interface CompanionControl {
  status(): CompanionStatus;
  setEnabled(enabled: boolean): Promise<CompanionStatus>;
  newCode(): CompanionStatus;
  forget(): CompanionStatus;
}

/** The machine's IPv4 addresses other than loopback. */
export function lanAddresses(
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): string[] {
  return Object.values(interfaces)
    .flatMap((entries) => entries ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address);
}

export function companionControl(options: {
  readonly pairing: CompanionPairing;
  readonly server: Pick<CompanionServer, 'start' | 'stop' | 'running'>;
  readonly settings: () => { readonly enabled: boolean; readonly port: number };
  readonly saveEnabled: (enabled: boolean) => Promise<void>;
  readonly addresses?: () => string[];
}): CompanionControl & { readonly startIfEnabled: () => Promise<void> } {
  let error: string | null = null;
  const addresses = options.addresses ?? (() => lanAddresses());
  const status = (): CompanionStatus => {
    const { enabled, port } = options.settings();
    return {
      enabled,
      running: options.server.running(),
      port,
      urls: options.server.running()
        ? addresses().map((address) => `http://${address}:${port}/`)
        : [],
      code: options.pairing.code() ?? null,
      devices: options.pairing.devices(),
      error,
    };
  };
  const start = async (): Promise<void> => {
    error = null;
    try {
      await options.server.start(options.settings().port);
    } catch (failure) {
      error = (failure as Error).message;
    }
  };
  return {
    status,
    startIfEnabled: async () => {
      if (options.settings().enabled) await start();
    },
    setEnabled: async (enabled) => {
      await options.saveEnabled(enabled);
      if (enabled) {
        await start();
        if (options.server.running()) options.pairing.newCode();
      } else {
        error = null;
        await options.server.stop();
        options.pairing.forget();
      }
      return status();
    },
    newCode: () => {
      if (options.server.running()) options.pairing.newCode();
      return status();
    },
    forget: () => {
      options.pairing.forget();
      return status();
    },
  };
}
