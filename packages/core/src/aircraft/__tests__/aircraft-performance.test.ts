import { describe, expect, it } from 'vitest';
import { LnmPerfError, missingPerformance, parseLnmPerf } from '../aircraft-performance';

const file = (
  cruise: string,
  usable: string,
  volume = '0',
) => `<?xml version="1.0" encoding="UTF-8"?>
<LittleNavmap>
  <AircraftPerf>
    <Options>
      <Name>Beechcraft Baron 58 &amp; tips</Name>
      <AircraftType>BE58</AircraftType>
      <FuelAsVolume>${volume}</FuelAsVolume>
      <JetFuel>0</JetFuel>
    </Options>
    <Perf>
      <TaxiFuelLbsGal>12.000</TaxiFuelLbsGal>
      <UsableFuelLbsGal>${usable}</UsableFuelLbsGal>
      <MinRunwayLengthFt>0.000</MinRunwayLengthFt>
      <Climb>
        <FuelFlowLbsGalPerHour>180.000</FuelFlowLbsGalPerHour>
        <SpeedKtsTAS>120.000</SpeedKtsTAS>
        <VertSpeedFtPerMin>900.000</VertSpeedFtPerMin>
      </Climb>
      <Cruise>
        ${cruise}
      </Cruise>
      <Descent>
        <FuelFlowLbsGalPerHour>0.000</FuelFlowLbsGalPerHour>
        <SpeedKtsTAS>0.000</SpeedKtsTAS>
        <VertSpeedFtPerMin>0.000</VertSpeedFtPerMin>
      </Descent>
    </Perf>
  </AircraftPerf>
</LittleNavmap>`;

describe('Little Navmap performance files', () => {
  it('reads the profile, in its fuel unit', () => {
    const profile = parseLnmPerf(
      file(
        '<FuelFlowLbsGalPerHour>27.5</FuelFlowLbsGalPerHour><SpeedKtsTAS>190</SpeedKtsTAS>',
        '166',
        '1',
      ),
      'baron.lnmperf',
    );
    expect(profile).toMatchObject({
      name: 'Beechcraft Baron 58 & tips',
      aircraftType: 'BE58',
      source: 'lnmperf',
      fileName: 'baron.lnmperf',
      fuelUnit: 'gal',
      jetFuel: false,
      usableFuel: 166,
      taxiFuel: 12,
      cruise: { speedKts: 190, fuelFlowPerHour: 27.5 },
      climb: { speedKts: 120, fuelFlowPerHour: 180, verticalSpeedFpm: 900 },
      descent: { speedKts: null, fuelFlowPerHour: null, verticalSpeedFpm: null },
      minRunwayFeet: null,
    });
    expect(missingPerformance(profile)).toEqual([]);
  });

  it('reads an unset 0 as missing, and says what a ferry plan lacks', () => {
    const profile = parseLnmPerf(
      file(
        '<FuelFlowLbsGalPerHour>0.000</FuelFlowLbsGalPerHour><SpeedKtsTAS>0.000</SpeedKtsTAS>',
        '0.000',
      ),
    );
    expect(profile.fuelUnit).toBe('lbs');
    expect(missingPerformance(profile)).toEqual(['usableFuel', 'cruiseSpeed', 'cruiseFuelFlow']);
  });

  it('refuses another file', () => {
    expect(() => parseLnmPerf('<flight-plan/>')).toThrow(LnmPerfError);
  });
});
