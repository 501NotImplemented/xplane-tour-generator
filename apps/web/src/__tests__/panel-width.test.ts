import { describe, expect, it } from 'vitest';
import { PanelWidth, clampPanelWidth, savedPanelWidth } from '../panel-width';

describe('clampPanelWidth', () => {
  it('keeps the panel wide enough for its forms and the map wide enough to use', () => {
    expect(clampPanelWidth(100, 1600)).toBe(PanelWidth.min);
    expect(clampPanelWidth(1500, 1600)).toBe(1600 - PanelWidth.mapMin);
    expect(clampPanelWidth(612.4, 1600)).toBe(612);
    expect(clampPanelWidth(500, 400)).toBe(PanelWidth.min);
  });
});

describe('savedPanelWidth', () => {
  it('reads a kept width, and falls back to the initial one', () => {
    expect(savedPanelWidth('520')).toBe(520);
    expect(savedPanelWidth(null)).toBe(PanelWidth.initial);
    expect(savedPanelWidth('wide')).toBe(PanelWidth.initial);
  });
});
