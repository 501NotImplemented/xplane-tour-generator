import { describe, expect, it } from 'vitest';
import { AirspaceKind, AltitudeDatum, AltitudeUnit, type LegAirspace } from '@xtour/core';
import { AirspaceGroup, airspaceGroup, legMarkFeatures } from '../leg-mark-layers';
import { NoMarks, type LegMarks } from '../leg-marks';
import { LegMarkLegendEntries } from '../MapLegend';
import { MapColor } from '../map.constants';

const ctr: LegAirspace = {
  name: 'CTR FRANKFURT',
  kind: AirspaceKind.ctr,
  icaoClass: 'D',
  lower: { value: 0, unit: AltitudeUnit.feet, datum: AltitudeDatum.ground },
  upper: { value: 2500, unit: AltitudeUnit.feet, datum: AltitudeDatum.sea },
  polygon: [
    [8.5, 49.6],
    [8.8, 49.6],
    [8.8, 50],
    [8.5, 49.6],
  ],
  entryNm: 0,
  exitNm: 8,
};

describe('what opened legs pass, on the map', () => {
  it('colours airspaces by what the pilot must do', () => {
    expect(airspaceGroup(AirspaceKind.ctr)).toBe(AirspaceGroup.controlled);
    expect(airspaceGroup(AirspaceKind.danger)).toBe(AirspaceGroup.restricted);
    expect(airspaceGroup(AirspaceKind.gliding)).toBe(AirspaceGroup.other);
  });

  it('draws a mark shared by two opened legs once', () => {
    const point = {
      name: 'LIMA',
      latitude: 49.9,
      longitude: 8.6,
      compulsory: true,
      onTheWay: false,
      airport: 'EDFE',
      distanceNm: 3,
      direction: 'n' as const,
    };
    const marks: LegMarks = { sights: [], points: [point, point], airspaces: [ctr, ctr] };
    const features = legMarkFeatures(marks);
    expect(features.points.features).toHaveLength(1);
    expect(features.points.features[0]?.properties).toEqual({ name: 'LIMA', compulsory: true });
    expect(features.airspaces.features).toHaveLength(1);
    expect(features.airspaces.features[0]?.properties.group).toBe(AirspaceGroup.controlled);
    expect(legMarkFeatures(NoMarks).sights.features).toEqual([]);
  });

  it('explains every colour in the legend', () => {
    const shown = new Set(LegMarkLegendEntries.map((entry) => entry.fill));
    for (const color of [
      MapColor.sight,
      MapColor.reportingPoint,
      MapColor.controlledAirspace,
      MapColor.restrictedAirspace,
      MapColor.otherAirspace,
    ]) {
      expect(shown).toContain(color);
    }
  });
});
