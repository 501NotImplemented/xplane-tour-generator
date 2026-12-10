/**
 * The width of the side panel beside the map: the pilot drags the edge
 * between them, and the width is kept for the next visit.
 */

export const PanelWidth = {
  /** The panel's width when nothing is kept, pixels (as in the styles). */
  initial: 440,
  /** Narrower, and the forms no longer fit. */
  min: 300,
  /** The map keeps at least this much of the window. */
  mapMin: 320,
  /** One arrow key press. */
  step: 16,
  /** Shift with an arrow key. */
  bigStep: 80,
  storageKey: 'xtour.panel.width',
} as const;

/** A width the panel can have in a window this wide. */
export function clampPanelWidth(width: number, windowWidth: number): number {
  const max = Math.max(PanelWidth.min, windowWidth - PanelWidth.mapMin);
  return Math.round(Math.min(Math.max(width, PanelWidth.min), max));
}

/** The kept width, or the initial one when none is kept or it is not a number. */
export function savedPanelWidth(saved: string | null): number {
  const width = Number(saved);
  return saved !== null && Number.isFinite(width) && width > 0 ? width : PanelWidth.initial;
}
