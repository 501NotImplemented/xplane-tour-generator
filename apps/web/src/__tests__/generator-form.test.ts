import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  GeneratorProblem,
  RouteTopology,
  TestPresetId,
  TestPresets,
  WarningCode,
  type GeneratorAirport,
  type RouteCandidate,
} from '@xtour/core';
import {
  DefaultGeneratorForm,
  fromPreset,
  problemKey,
  routeStops,
  toRequestBody,
  warningText,
  withAircraftClass,
} from '../generator-form';

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

/** The value, or a failed test when it is missing. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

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
      allowMilitary: false,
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

  it('sends the planned time as UTC and limits only when they are set', () => {
    const body = toRequestBody(
      {
        ...DefaultGeneratorForm,
        plannedAt: '2027-01-15T18:30',
        maxTotalNm: '400',
        maxRadiusNm: 'x',
      },
      null,
    );
    expect(body.plannedAt).toBe('2027-01-15T18:30:00Z');
    expect(body.maxTotalNm).toBe(400);
    expect(body).not.toHaveProperty('maxRadiusNm');
    // A radius only means something for a loop.
    const p2p = toRequestBody(
      { ...DefaultGeneratorForm, topology: RouteTopology.pointToPoint, maxRadiusNm: '80' },
      null,
    );
    expect(p2p).not.toHaveProperty('maxRadiusNm');
  });

  it('fills the form from a test preset', () => {
    const alaska = present(TestPresets.find((preset) => preset.id === TestPresetId.alaska));
    const form = fromPreset(alaska);
    expect(form).toMatchObject({
      departure: 'PAMR',
      seed: 'alaska',
      plannedAt: '2027-01-15T18:30',
      sameCountry: true,
    });
    expect(toRequestBody(form, 'US')).toMatchObject({
      countries: ['US'],
      plannedAt: '2027-01-15T18:30:00Z',
      seed: 'alaska',
    });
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
    expect(warningText({ code: WarningCode.darkLeg, leg: 2 }, t)).toBe(
      `${CommonKey.generatorWarningDark} {"leg":3}`,
    );
    expect(warningText({ code: WarningCode.militaryAirport, ident: 'ETAR' }, t)).toContain('ETAR');
  });

  it('has a message for every problem', () => {
    for (const problem of Object.values(GeneratorProblem)) {
      expect(problemKey(problem)).toMatch(/^generator\.problem/);
    }
  });

  it('names each stop of a route once, not the return to the base of a loop', () => {
    const airport = (ident: string, name: string) => ({ ident, name }) as GeneratorAirport;
    const candidate = {
      airports: [
        airport('UKKK', 'Kyiv Zhuliany'),
        airport('UKBI', 'Bila Tserkva'),
        airport('UKKK', 'Kyiv Zhuliany'),
      ],
    } as unknown as RouteCandidate;
    expect(routeStops(candidate)).toEqual([
      { ident: 'UKKK', name: 'Kyiv Zhuliany' },
      { ident: 'UKBI', name: 'Bila Tserkva' },
      { ident: 'UKKK' },
    ]);
  });
});
