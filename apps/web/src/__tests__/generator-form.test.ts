import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  GeneratorProblem,
  RouteTopology,
  WarningCode,
} from '@xtour/core';
import {
  DefaultGeneratorForm,
  problemKey,
  toRequestBody,
  warningText,
  withAircraftClass,
} from '../generator-form';

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

describe('generator form', () => {
  it('sends a loop without destination, seed or countries when none are given', () => {
    const body = toRequestBody(
      { ...DefaultGeneratorForm, departure: ' edfe ', destination: 'EDDF' },
      'DE',
    );
    expect(body).toEqual({
      topology: RouteTopology.radialLoop,
      departure: 'EDFE',
      stops: DefaultGeneratorForm.stops,
      aircraftClass: AircraftClassId.lightPiston,
      avoidHubs: true,
      allowClosed: false,
    });
  });

  it('sends the destination, the departure country and the seed when asked', () => {
    const body = toRequestBody(
      {
        ...DefaultGeneratorForm,
        topology: RouteTopology.pointToPoint,
        departure: 'UKLL',
        destination: 'edfe',
        sameCountry: true,
        seed: '42',
      },
      'UA',
    );
    expect(body).toMatchObject({ destination: 'EDFE', countries: ['UA'], seed: 42 });
    expect(toRequestBody({ ...DefaultGeneratorForm, seed: 'alaska' }, null).seed).toBe('alaska');
  });

  it('takes the avoid-hubs default from the aircraft class', () => {
    const jet = withAircraftClass(DefaultGeneratorForm, AircraftClassId.jet);
    expect(jet.avoidHubs).toBe(AircraftClasses[AircraftClassId.jet].avoidHubs);
    expect(jet.avoidHubs).toBe(false);
  });

  it('numbers legs from one in warnings', () => {
    expect(warningText({ code: WarningCode.noAlternate, leg: 0, radiusNm: 50 }, t)).toBe(
      `${CommonKey.generatorWarningNoAlternate} {"leg":1,"radius":50}`,
    );
    expect(warningText({ code: WarningCode.hubUsed, ident: 'EDDF' }, t)).toContain('EDDF');
  });

  it('has a message for every problem', () => {
    for (const problem of Object.values(GeneratorProblem)) {
      expect(problemKey(problem)).toMatch(/^generator\.problem/);
    }
  });
});
