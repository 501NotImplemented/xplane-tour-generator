import { describe, expect, it } from 'vitest';
import { LnmRunwayType, parseRunwayType, runwayFit, tourAircraftPerformance } from '../runway-need';
import { parseLnmPerf } from '../aircraft-performance';

const field = (
  ...runways: { lengthMeters: number; surface: string; kind?: 'land' | 'water' }[]
) => ({
  runways,
});

describe('parseRunwayType', () => {
  it("reads Little Navmap's runway types, whatever their case", () => {
    expect(parseRunwayType('SOFT')).toBe(LnmRunwayType.soft);
    expect(parseRunwayType('Amphibian')).toBe(LnmRunwayType.amphibian);
    expect(parseRunwayType('')).toBeNull();
    expect(parseRunwayType('skids')).toBeNull();
  });
});

describe('runwayFit', () => {
  const grass = field({ lengthMeters: 450, surface: 'grass' });
  it('takes a soft field for a soft-runway aircraft, not for a hard-runway one', () => {
    expect(runwayFit(grass, { minRunwayMeters: 400, runwayType: LnmRunwayType.soft })).toEqual({
      fits: true,
      longestMeters: 450,
    });
    expect(runwayFit(grass, { minRunwayMeters: null, runwayType: LnmRunwayType.hard })).toEqual({
      fits: false,
      longestMeters: 0,
    });
  });
  it('wants the runway as long as the file says', () => {
    expect(runwayFit(grass, { minRunwayMeters: 500, runwayType: null }).fits).toBe(false);
  });
  it('lands a floatplane on water and an amphibian on both', () => {
    const lake = field({ lengthMeters: 2000, surface: 'water', kind: 'water' });
    expect(runwayFit(lake, { minRunwayMeters: null, runwayType: LnmRunwayType.water }).fits).toBe(
      true,
    );
    expect(runwayFit(grass, { minRunwayMeters: null, runwayType: LnmRunwayType.water }).fits).toBe(
      false,
    );
    expect(
      runwayFit(grass, { minRunwayMeters: null, runwayType: LnmRunwayType.amphibian }).fits,
    ).toBe(true);
  });
});

describe('tourAircraftPerformance', () => {
  it('keeps what the tour is checked against, in meters', () => {
    const performance = parseLnmPerf(
      `<LittleNavmap><AircraftPerf><Options><Name>Archer</Name><AircraftType>P28A</AircraftType></Options>
       <Perf><MinRunwayLengthFt>1640.42</MinRunwayLengthFt><RunwayType>SOFT</RunwayType>
       <Cruise><SpeedKtsTAS>120</SpeedKtsTAS></Cruise></Perf></AircraftPerf></LittleNavmap>`,
      'Archer.lnmperf',
    );
    expect(tourAircraftPerformance(performance, new Date('2026-12-10T06:00:00Z'))).toEqual({
      name: 'Archer',
      aircraftType: 'P28A',
      fileName: 'Archer.lnmperf',
      minRunwayMeters: 500,
      runwayType: LnmRunwayType.soft,
      cruiseKts: 120,
      readAt: '2026-12-10T06:00:00.000Z',
    });
  });
});
