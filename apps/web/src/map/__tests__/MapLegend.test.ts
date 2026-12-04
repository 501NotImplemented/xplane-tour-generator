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
