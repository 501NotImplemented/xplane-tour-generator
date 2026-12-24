/**
 * Identity of the application: the names under which it appears to the user,
 * to the operating system (data folders, window titles) and to X-Plane (the
 * plugin folder). Every other module takes these values from here instead of
 * spelling them again.
 */
export const Application = {
  /** Stable identifier used for folders and file names; never translated. */
  id: 'XTourGenerator',
  /** Lower-case identifier for platforms that prefer it (XDG folders on Linux). */
  idLowerCase: 'xtour-generator',
  /** Product name. Shown untranslated, like any brand name. */
  displayName: 'X-Plane Tour Generator',
  version: '0.9.10',
} as const;

/** Minimum X-Plane version the simulator integration supports (plan, section 11). */
export const MinimumXPlaneVersion = '12.4.4';
