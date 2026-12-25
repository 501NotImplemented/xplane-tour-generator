import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
  AircraftClassId,
  AircraftClasses,
  CommonKey,
  EventCatalog,
  GeneratorProblem,
  LandingSource,
  RouteTopology,
  TestPresetId,
  TestPresets,
  WarningCode,
  type GeneratorAirport,
  type GeneratorRequest,
  type RouteCandidate,
} from '@xtour/core';
import {
  DefaultGeneratorForm,
  eventOf,
  identList,
  isOwnEvent,
  ownEventOf,
  withCatalogEvent,
  candidateKey,
  defaultTourDescription,
  defaultTourName,
  fromPreset,
  lastLandingText,
  problemKey,
  routeStops,
  toRequestBody,
  legWarnings,
  warningLines,
  warningText,
  withAircraftClass,
  withRequest,
  mustPassLine,
  mustPassOf,
  withPickedPoint,
} from '../generator-form';

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction;

/** The value, or a failed test when it is missing. */
function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value');
  return value;
}

describe('generator form', () => {
  it('avoids the visited airports only when asked to', () => {
    const visited = ['EDFE', 'EDFM'];
    expect(toRequestBody(DefaultGeneratorForm, null, visited).avoided).toBeUndefined();
    expect(
      toRequestBody({ ...DefaultGeneratorForm, avoidVisited: true }, null, visited).avoided,
    ).toEqual(visited);
    expect(toRequestBody({ ...DefaultGeneratorForm, avoidVisited: true }, null).avoided).toBe(
      undefined,
    );
  });

  it('says where the last landing was and how it is known', () => {
    expect(
      lastLandingText(
        { ident: 'EDFE', at: '2027-06-16T18:00:00.000Z', source: LandingSource.recorder },
        t,
      ),
    ).toBe(
      `${CommonKey.generatorContinueHint} ${JSON.stringify({ ident: 'EDFE', date: '2027-06-16', source: CommonKey.generatorSourceRecorder })}`,
    );
  });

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
      clearCustoms: true,
      preferSights: true,
      folderScenery: 'prefer',
    });
  });

  it('clears customs by default and keeps the choice of a request that has none', () => {
    expect(DefaultGeneratorForm.clearCustoms).toBe(true);
    expect(DefaultGeneratorForm.preferSights).toBe(true);
    expect(toRequestBody(DefaultGeneratorForm, null).preferSights).toBe(true);
    const off = { ...DefaultGeneratorForm, clearCustoms: false };
    expect(toRequestBody(off, null).clearCustoms).toBe(false);
    const body: Record<string, unknown> = { ...toRequestBody(off, null) };
    delete body.clearCustoms;
    const request = { ...body, seed: 1, plannedAt: '2027-05-01T08:00:00Z' } as GeneratorRequest;
    // A surprise's request names no customs choice: the form keeps its own.
    expect(withRequest(DefaultGeneratorForm, request).clearCustoms).toBe(true);
    expect(withRequest(off, request).clearCustoms).toBe(false);
    expect(withRequest(off, { ...request, clearCustoms: true }).clearCustoms).toBe(true);
    // A request from before the option was scored without sights.
    const older: Record<string, unknown> = { ...request };
    delete older.preferSights;
    expect(
      withRequest(DefaultGeneratorForm, older as unknown as GeneratorRequest).preferSights,
    ).toBe(false);
    expect(withRequest(DefaultGeneratorForm, { ...request, preferSights: true }).preferSights).toBe(
      true,
    );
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

describe('saving a candidate', () => {
  const airport = (ident: string, name: string, isoCountry: string | null): GeneratorAirport => ({
    ident,
    name,
    latitude: 50,
    longitude: 8,
    kind: 'land',
    closed: false,
    isoCountry,
    airportType: 'small_airport',
    scheduledService: false,
    installedScenery: false,
    military: false,
    runways: [],
  });
  const egelsbach = airport('EDFE', 'Frankfurt-Egelsbach', 'DE');
  const route = (airports: GeneratorAirport[]): RouteCandidate =>
    ({ airports, legs: [], totalNm: 0, flightMinutes: 0, days: 1 }) as unknown as RouteCandidate;

  it('names a loop by its country and departure, not by idents', () => {
    const loop = route([
      egelsbach,
      airport('EDFM', 'Mannheim City', 'DE'),
      airport('EDFZ', 'Mainz-Finthen', 'DE'),
      egelsbach,
    ]);
    const name = defaultTourName(loop, RouteTopology.radialLoop, t, 'en');
    expect(name).toMatch(new RegExp(`^${CommonKey.generatorNameInCountry} `, 'i'));
    expect(name).toContain('"countries":"Germany"');
    expect(name).toContain(CommonKey.generatorNameLoop);
    expect(name).not.toContain('EDFM');
  });

  it('names an out-and-back by the field it goes to: a $100 hamburger', () => {
    const home = airport('X1', 'Home', null);
    const lunch = route([home, airport('X2', 'Mannheim City', null), home]);
    const words = ((key: string, values?: { name?: string }) =>
      key === CommonKey.generatorNameHamburger
        ? `$100 hamburger at ${values?.name}`
        : key) as unknown as typeof t;
    expect(defaultTourName(lunch, RouteTopology.radialLoop, words, 'en')).toBe(
      '$100 hamburger at Mannheim City',
    );
  });

  it('opens a name with a capital letter', () => {
    const loop = route([airport('X1', 'Innsbruck', null), airport('X2', 'Two', null)]);
    const words = ((key: string, values?: { name?: string }) =>
      key === CommonKey.generatorNameLoop
        ? `loop from ${values?.name}`
        : key) as unknown as typeof t;
    expect(defaultTourName(loop, RouteTopology.radialLoop, words, 'en')).toBe(
      'Loop from Innsbruck',
    );
  });

  it('names a route across countries, and one without countries by its ends', () => {
    const across = route([egelsbach, airport('LFST', 'Strasbourg', 'FR')]);
    expect(defaultTourName(across, RouteTopology.pointToPoint, t, 'en')).toContain(
      '"countries":"Germany and France"',
    );
    const unknown = route([airport('X1', 'One', null), airport('X2', 'Two', null)]);
    const key = CommonKey.generatorNamePointToPoint as string;
    expect(defaultTourName(unknown, RouteTopology.pointToPoint, t, 'en')).toBe(
      `${key.charAt(0).toUpperCase()}${key.slice(1)} {"from":"One","to":"Two"}`,
    );
  });

  it('lists every airport with its ident in the description', () => {
    const loop = route([egelsbach, airport('EDFM', 'Mannheim City', 'DE'), egelsbach]);
    expect(defaultTourDescription(loop)).toBe(
      'EDFE Frankfurt-Egelsbach → EDFM Mannheim City → EDFE Frankfurt-Egelsbach',
    );
  });

  it('keys candidates by request and route, so a new route gets a fresh card', () => {
    const request = { seed: 1, plannedAt: '2027-01-15T18:30:00.000Z' } as GeneratorRequest;
    const first = route([egelsbach]);
    const second = route([airport('PAMR', 'Merrill Field', 'US')]);
    expect(candidateKey(request, first, 0)).not.toBe(candidateKey(request, second, 0));
    expect(candidateKey(request, first, 0)).not.toBe(
      candidateKey({ ...request, seed: 2 }, first, 0),
    );
  });
});

describe('an event to fly to', () => {
  const form = {
    ...DefaultGeneratorForm,
    eventName: ' Grid fly-in ',
    eventStart: '2027-07-20',
    eventEnd: '2027-07-26',
    eventUrl: '',
  };

  it('goes into the request only with a name and both dates', () => {
    expect(eventOf(form)).toEqual({
      event: { name: 'Grid fly-in', url: null, startDate: '2027-07-20', endDate: '2027-07-26' },
    });
    expect(eventOf({ ...form, eventEnd: '' })).toEqual({});
    expect(eventOf({ ...form, eventName: ' ' })).toEqual({});
  });
});

describe('calendar events in the form', () => {
  const byId = (id: string) => {
    const event = EventCatalog.find((entry) => entry.id === id);
    if (event === undefined) throw new Error(id);
    return event;
  };

  it('fills the destination, name, website and dates; clears dates not published', () => {
    const dated = withCatalogEvent(DefaultGeneratorForm, byId('airventure-2027'));
    expect(dated).toMatchObject({
      destination: 'KOSH',
      eventName: 'EAA AirVenture Oshkosh',
      eventStart: '2027-07-26',
      eventEnd: '2027-08-01',
    });
    const undated = withCatalogEvent(dated, byId('farnborough'));
    expect(undated).toMatchObject({ destination: 'EGLF', eventStart: '', eventEnd: '' });
    expect(eventOf(undated)).toEqual({});
  });

  it('keeps the event in the form as an own event, and tells own from built-in', () => {
    expect(ownEventOf(DefaultGeneratorForm)).toBeUndefined();
    const form = { ...withCatalogEvent(DefaultGeneratorForm, byId('farnborough')), eventUrl: '' };
    expect(ownEventOf(form)).toEqual({ name: 'Farnborough International Airshow', ident: 'EGLF' });
    expect(isOwnEvent(byId('farnborough'))).toBe(false);
    expect(isOwnEvent({ ...byId('farnborough'), id: '00000000-0000-4000-8000-000000000001' })).toBe(
      true,
    );
  });
});

describe('ident lists', () => {
  it('splits by spaces and commas, upper-cases and keeps each once', () => {
    expect(identList(' ukll, EPRZ;lzkz  ukll ')).toEqual(['UKLL', 'EPRZ', 'LZKZ']);
    expect(identList('')).toEqual([]);
  });
});

describe('the arrival procedure link', () => {
  it('goes into the request only when given', () => {
    const form = {
      ...DefaultGeneratorForm,
      destination: 'KOSH',
      eventName: 'AirVenture',
      eventStart: '2027-07-26',
      eventEnd: '2027-08-01',
    };
    expect(eventOf(form).event?.arrivalUrl).toBeUndefined();
    expect(
      eventOf({ ...form, eventArrivalUrl: ' https://example.org/notam ' }).event?.arrivalUrl,
    ).toBe('https://example.org/notam');
  });
});

describe("the event's overflow airports", () => {
  it('go into the request as idents, and come back into the form', () => {
    const form = {
      ...DefaultGeneratorForm,
      destination: 'KOSH',
      eventName: 'AirVenture',
      eventStart: '2027-07-26',
      eventEnd: '2027-08-01',
      eventAlternates: 'kfld, katw',
    };
    expect(eventOf(form).event?.alternates).toEqual(['KFLD', 'KATW']);
    expect(eventOf({ ...form, eventAlternates: ' ' }).event?.alternates).toBeUndefined();
  });
});

describe('warning lines', () => {
  it('says a repeated leg warning once, naming its legs, problems first', () => {
    const lines = warningLines(
      [
        { code: WarningCode.legTooShort, leg: 0, limitNm: 40 },
        { code: WarningCode.legTooShort, leg: 1, limitNm: 40 },
        { code: WarningCode.legTooShort, leg: 5, limitNm: 40 },
        { code: WarningCode.legTooLong, leg: 3, limitNm: 150 },
        { code: WarningCode.closedAirport, ident: 'EDXX' },
      ],
      t,
    );
    expect(lines.map((line) => [line.problem, line.text])).toEqual([
      [true, 'generator.warningClosed {"ident":"EDXX"}'],
      [false, 'generator.warningLegsTooShort {"legs":"1, 2, 6","limit":40}'],
      [false, 'generator.warningLegTooLong {"leg":4,"limit":150}'],
    ]);
  });
});

describe('leg warnings', () => {
  it('marks a leg by its own warnings and by those of the airport it lands at', () => {
    const notes = legWarnings(
      [
        { code: WarningCode.legTooShort, leg: 1, limitNm: 40 },
        { code: WarningCode.closedAirport, ident: 'EDXX' },
      ],
      [{ to: 'EDAA' }, { to: 'EDXX' }, { to: 'EDBB' }],
      t,
    );
    expect([...notes.keys()]).toEqual([1]);
    expect(notes.get(1)?.map((note) => note.problem)).toEqual([false, true]);
  });
});

describe('places to fly over', () => {
  const place = { name: 'Castle', latitude: 49.96123, longitude: 24.8912, radiusNm: null };

  it('adds a place picked on the map as a line', () => {
    const once = withPickedPoint(DefaultGeneratorForm, place);
    expect(once.mustPass).toBe('49.9612 24.8912');
    expect(withPickedPoint(once, { ...place, radiusNm: 1 }).mustPass).toBe(
      '49.9612 24.8912\n49.9612 24.8912 1',
    );
  });

  it('sends the places looked up, and nothing without any', () => {
    expect(toRequestBody(DefaultGeneratorForm, null).mustPass).toBeUndefined();
    const places = mustPassOf([
      { ident: null, name: 'Castle', latitude: 49.96, longitude: 24.89, radiusNm: 2 },
      { ident: 'LOWS', name: 'Salzburg', latitude: 47.79, longitude: 13.0, radiusNm: 3 },
      {
        ident: 'EDLB',
        name: 'Borkenberge',
        latitude: 51.78,
        longitude: 7.29,
        radiusNm: null,
        action: 'touch-and-go',
      },
    ]);
    expect(places).toEqual([
      { ident: null, name: 'Castle', latitude: 49.96, longitude: 24.89, radiusNm: 2 },
      // An airport keeps its code: the leg's rules show "LOWS 3" again.
      { ident: 'LOWS', name: 'Salzburg', latitude: 47.79, longitude: 13.0, radiusNm: 3 },
    ]);
    expect(toRequestBody(DefaultGeneratorForm, null, [], [], places).mustPass).toEqual(places);
    expect(mustPassLine({ latitude: 50, longitude: 30 })).toBe('50.0000 30.0000');
  });
});
