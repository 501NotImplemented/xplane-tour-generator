import { describe, expect, it } from 'vitest';
import { LegendEntries } from '../MapLegend';
import { MapColor } from '../map.constants';

describe('map legend', () => {
  it('explains every colour an airport or cluster can have', () => {
    const shown = new Set(LegendEntries.flatMap((entry) => [entry.fill, entry.ring]));
    for (const color of [
      MapColor.land_airport,
      MapColor.seaplane,
      MapColor.heliport,
      MapColor.closed,
      MapColor.installed,
      MapColor.toInstall,
      MapColor.cluster,
    ]) {
      expect(shown).toContain(color);
    }
  });

  it('names each entry with its own key', () => {
    const labels = LegendEntries.map((entry) => entry.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('grand tour legend', () => {
  // Asked: the current part in a colour of its own, and a legend saying what each colour means.
  it('explains the current part, the other parts and those flown, each its own colour', async () => {
    const { GrandTourLegendEntries } = await import('../MapLegend');
    expect(GrandTourLegendEntries.map((entry) => entry.fill)).toEqual([
      MapColor.currentPart,
      MapColor.route,
      MapColor.targetVisited,
    ]);
    expect(new Set(GrandTourLegendEntries.map((entry) => entry.fill)).size).toBe(3);
    expect(GrandTourLegendEntries.every((entry) => entry.line === true)).toBe(true);
  });
});
