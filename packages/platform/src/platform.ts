/**
 * Which operating system the application runs on.
 *
 * Shared packages never test `process.platform` themselves; they receive a
 * `PlatformKind` from the application edge, so the same code paths can be
 * exercised for every platform in tests on any machine (plan, section 2).
 */

export const PlatformKind = {
  windows: 'windows',
  linux: 'linux',
  macos: 'macos',
} as const;
export type PlatformKind = (typeof PlatformKind)[keyof typeof PlatformKind];

const NodePlatformToKind: Readonly<Partial<Record<NodeJS.Platform, PlatformKind>>> = {
  win32: PlatformKind.windows,
  linux: PlatformKind.linux,
  darwin: PlatformKind.macos,
};

export class UnsupportedPlatformError extends Error {
  constructor(readonly nodePlatform: string) {
    super(`Unsupported operating system: ${nodePlatform}`);
  }
}

export function detectPlatform(nodePlatform: NodeJS.Platform = process.platform): PlatformKind {
  const kind = NodePlatformToKind[nodePlatform];
  if (kind === undefined) throw new UnsupportedPlatformError(nodePlatform);
  return kind;
}
