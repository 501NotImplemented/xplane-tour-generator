import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import {
  ApiHeader,
  ApiPath,
  Application,
  airportPath,
  areaOutlinePath,
  i18nResourcesPath,
  airportMapUrl,
  airportSearchUrl,
  type AirportDatabaseStatus,
  type AirportSearchFilters,
  type AirportSummary,
  type GeneratorAirport,
  type GeneratorResult,
  type ScoreWeights,
  seedFromText,
} from '@xtour/core';
import { LocaleStore } from '../../i18n/locale-store';
import { EventHub } from '../event-hub';
import { createHttpServer } from '../http-server';
import { RequestGuard } from '../request-guard';

const logger = pino({ level: 'silent' });
const builtInLocales = fileURLToPath(new URL('../../../../../locales/', import.meta.url));
const token = 'secret-token';
const port = 47615;
const headers = { host: `127.0.0.1:${port}` };

let temporary: string;
beforeEach(async () => {
  temporary = await mkdtemp(path.join(os.tmpdir(), 'xtour-http-'));
});
afterEach(async () => {
  await rm(temporary, { recursive: true, force: true });
});

async function createServer(extra: Partial<Parameters<typeof createHttpServer>[0]> = {}) {
  const locales = new LocaleStore({ builtIn: builtInLocales, user: temporary }, logger);
  await locales.reload();
  let language = 'en';
  let windowRequests = 0;
  const webRoot = path.join(temporary, 'web');
  await mkdir(webRoot);
  await writeFile(path.join(webRoot, 'index.html'), '<!doctype html><title>t</title>');
  const server = await createHttpServer({
    logger,
    guard: new RequestGuard(token, () => port),
    events: new EventHub(),
    locales,
    webRoot,
    startedAt: Date.now(),
    uiLanguage: () => language,
    setUiLanguage: async (next) => {
      language = next;
    },
    openWindow: () => {
      windowRequests += 1;
    },
    xplaneStatus: () => ({
      installationPath: null,
      pluginInstalled: false,
      plugin: { installedVersion: null, bundledVersion: null, updateAvailable: false },
      connected: false,
      pluginVersion: null,
      xplaneVersion: null,
      lastTelemetry: null,
      aircraft: null,
      refusal: null,
    }),
    airports: {
      sceneryToInstall: () => [],
      search: (query, filters = {}) => {
        searches.push({ query, filters });
        return query === 'zhul' ? [zhuliany] : [];
      },
      airport: (ident) => (ident === 'UKKK' ? { ...zhuliany, ...zhulianyDetail } : undefined),
      countries: () => [{ code: 'UA', name: 'Ukraine', airportCount: 120 }],
      mapPoints: (filters = {}) =>
        filters.kinds?.includes('heliport') ? [] : [['UKKK', 30.45, 50.4, 'land', 2, 2310, null]],
      current: () => airportStatus,
      updateOurAirports: async () => {
        ourAirportsUpdates.push(true);
        return airportStatus;
      },
      refresh: async (force = false) => {
        refreshes.push(force);
        return airportStatus;
      },
      generatorPool: () => generatorPool,
      ourAirportsSnapshot: () => null,
    },
    ...extra,
  });
  return {
    server,
    language: () => language,
    windowRequests: () => windowRequests,
    refreshes,
  };
}

const zhuliany: AirportSummary = {
  ident: 'UKKK',
  kind: 'land',
  name: 'Zhuliany',
  latitude: 50.4,
  longitude: 30.45,
  icaoCode: 'UKKK',
  iataCode: 'IEV',
  countryCode: 'UKR',
  countryName: 'Ukraine',
  isoCountry: 'UA',
  airportType: 'medium_airport',
  scheduledService: false,
  city: 'Kiev',
  closed: false,
  longestRunwayMeters: 2310,
  installedScenery: true,
  gateway3d: false,
};
/** Three grass strips in a row, 1.5° of longitude (about 58 NM) apart. */
const generatorPool: GeneratorAirport[] = ['XA', 'XB', 'XC'].map((ident, index) => ({
  ident,
  name: `Field ${ident}`,
  latitude: 50,
  longitude: 30 + index * 1.5,
  kind: 'land',
  closed: false,
  isoCountry: 'UA',
  airportType: 'small_airport',
  scheduledService: false,
  installedScenery: false,
  military: false,
  runways: [{ lengthMeters: 900, surface: 'grass' }],
}));

const zhulianyDetail = {
  elevationFeet: 557,
  faaCode: null,
  localCode: null,
  regionCode: 'UK',
  state: 'Kiev',
  isoRegion: 'UA-30',
  wikipediaLink: null,
  runways: [],
  frequencies: [],
  sceneryPacks: [{ packName: 'UKKK Zhuliany', kind: 'custom' }],
};
const airportStatus: AirportDatabaseStatus = {
  state: 'ready',
  airportCount: 38886,
  progress: null,
  lastRefresh: null,
  error: null,
  ourAirportsSnapshot: '2026-12-04',
  ourAirportsDownloading: false,
  ourAirportsError: null,
};
const refreshes: boolean[] = [];
const ourAirportsUpdates: boolean[] = [];
const searches: { query: string; filters: AirportSearchFilters }[] = [];

describe('HTTP server', () => {
  it('reports health and serves the UI page', async () => {
    const { server } = await createServer();
    const health = await server.inject({ method: 'GET', url: ApiPath.health, headers });
    expect(health.json()).toMatchObject({ version: Application.version, uiLanguage: 'en' });
    const page = await server.inject({ method: 'GET', url: '/', headers });
    expect(page.statusCode).toBe(200);
    await server.close();
  });

  it('serves merged locale resources for i18next', async () => {
    const { server } = await createServer();
    const response = await server.inject({
      method: 'GET',
      url: i18nResourcesPath('uk', 'common'),
      headers,
    });
    expect(response.json()).toMatchObject({ tray: { open: 'Відкрити' } });
    await server.close();
  });

  it('changes the UI language only with the session token', async () => {
    const { server, language } = await createServer();
    const refused = await server.inject({
      method: 'PUT',
      url: ApiPath.settingsUiLanguage,
      headers,
      payload: { language: 'uk' },
    });
    expect(refused.statusCode).toBe(403);
    const accepted = await server.inject({
      method: 'PUT',
      url: ApiPath.settingsUiLanguage,
      headers: { ...headers, [ApiHeader.sessionToken]: token },
      payload: { language: 'uk' },
    });
    expect(accepted.statusCode).toBe(204);
    expect(language()).toBe('uk');
    await server.close();
  });

  it('rejects languages that have no locale', async () => {
    const { server } = await createServer();
    const response = await server.inject({
      method: 'PUT',
      url: ApiPath.settingsUiLanguage,
      headers: { ...headers, [ApiHeader.sessionToken]: token },
      payload: { language: 'xx' },
    });
    expect(response.statusCode).toBe(400);
    await server.close();
  });

  it('opens the window when another start hands off', async () => {
    const { server, windowRequests } = await createServer();
    await server.inject({
      method: 'POST',
      url: ApiPath.instanceOpenWindow,
      headers: { ...headers, [ApiHeader.sessionToken]: token },
    });
    expect(windowRequests()).toBe(1);
    await server.close();
  });

  it('opens web pages, and nothing else, in the default browser', async () => {
    const opened: string[] = [];
    const { server } = await createServer({ openLink: (url) => opened.push(url) });
    const post = (
      url: string,
      extra: Record<string, string> = { [ApiHeader.sessionToken]: token },
    ) =>
      server.inject({
        method: 'POST',
        url: ApiPath.openLink,
        headers: { ...headers, ...extra },
        payload: { url },
      });
    const link = 'https://fpl.ivao.aero/flight-plans/create?flightPlan=eyJ9%3D';
    expect((await post(link)).statusCode).toBe(204);
    for (const refused of ['file:///C:/Windows/notepad.exe', 'ms-settings:', 'C:\\a.exe', '--x'])
      expect((await post(refused)).statusCode).toBe(400);
    expect((await post(link, {})).statusCode).toBe(403);
    expect(opened).toEqual([link]);
    await server.close();
  });

  it('searches airports and returns one with its details', async () => {
    const { server } = await createServer();
    const found = await server.inject({
      method: 'GET',
      url: `${ApiPath.airportSearch}?q=zhul`,
      headers,
    });
    expect(found.json()).toEqual([zhuliany]);
    const detail = await server.inject({ method: 'GET', url: airportPath('UKKK'), headers });
    expect(detail.json()).toMatchObject({ ident: 'UKKK', elevationFeet: 557 });
    const map = await server.inject({ method: 'GET', url: airportMapUrl(), headers });
    expect(map.json()).toEqual([['UKKK', 30.45, 50.4, 'land', 2, 2310, null]]);
    const heliports = await server.inject({
      method: 'GET',
      url: airportMapUrl({ kinds: ['heliport'] }),
      headers,
    });
    expect(heliports.json()).toEqual([]);
    const countries = await server.inject({ method: 'GET', url: ApiPath.countries, headers });
    expect(countries.json()).toEqual([{ code: 'UA', name: 'Ukraine', airportCount: 120 }]);
    const missing = await server.inject({ method: 'GET', url: airportPath('NONE'), headers });
    expect(missing.statusCode).toBe(404);
    const tooMany = await server.inject({
      method: 'GET',
      url: `${ApiPath.airportSearch}?q=a&limit=5000`,
      headers,
    });
    expect(tooMany.statusCode).toBe(400);
    await server.close();
  });

  it('sends the outline of a country or region, and 404 for one it lacks', async () => {
    const outline = { code: 'ZZ-01', name: 'North', polygons: [] };
    const { server } = await createServer({
      areaOutline: async (code) => (code === 'ZZ-01' ? outline : undefined),
    });
    const found = await server.inject({ method: 'GET', url: areaOutlinePath('ZZ-01'), headers });
    expect(found.json()).toEqual(outline);
    const missing = await server.inject({ method: 'GET', url: areaOutlinePath('ZZ'), headers });
    expect(missing.statusCode).toBe(404);
    await server.close();
  });

  it('answers 503 for outlines when it has none', async () => {
    const { server } = await createServer();
    const none = await server.inject({ method: 'GET', url: areaOutlinePath('ZZ'), headers });
    expect(none.statusCode).toBe(503);
    await server.close();
  });

  it('passes search filters on, and refuses unknown ones', async () => {
    const { server } = await createServer();
    searches.length = 0;
    const filters: AirportSearchFilters = {
      kinds: ['land'],
      surfaces: ['asphalt', 'concrete'],
      minRunwayMeters: 1500,
      countries: ['UA'],
      types: ['large_airport'],
      openOnly: true,
      installedOnly: true,
      scheduledOnly: true,
    };
    const found = await server.inject({
      method: 'GET',
      url: airportSearchUrl('', filters, 10),
      headers,
    });
    expect(found.statusCode).toBe(200);
    expect(searches).toEqual([{ query: '', filters }]);

    for (const bad of ['kind=airship', 'surface=ice', 'country=UKR', 'minRunway=-1', 'open=yes']) {
      const refused = await server.inject({
        method: 'GET',
        url: `${ApiPath.airportSearch}?q=a&${bad}`,
        headers,
      });
      expect(refused.statusCode, bad).toBe(400);
    }
    await server.close();
  });

  it('updates from OurAirports on request, only with the session token', async () => {
    const { server } = await createServer();
    ourAirportsUpdates.length = 0;
    const refused = await server.inject({
      method: 'POST',
      url: ApiPath.ourAirportsUpdate,
      headers,
    });
    expect(refused.statusCode).toBe(403);
    const accepted = await server.inject({
      method: 'POST',
      url: ApiPath.ourAirportsUpdate,
      headers: { ...headers, [ApiHeader.sessionToken]: token },
    });
    expect(accepted.statusCode).toBe(202);
    expect(ourAirportsUpdates).toEqual([true]);
    await server.close();
  });

  it('refreshes the airport database on request, only with the session token', async () => {
    const { server, refreshes } = await createServer();
    refreshes.length = 0;
    const refused = await server.inject({
      method: 'POST',
      url: ApiPath.airportDatabaseRefresh,
      headers,
    });
    expect(refused.statusCode).toBe(403);
    const accepted = await server.inject({
      method: 'POST',
      url: ApiPath.airportDatabaseRefresh,
      headers: { ...headers, [ApiHeader.sessionToken]: token },
      payload: { force: true },
    });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.json()).toMatchObject({ state: 'ready', airportCount: 38886 });
    expect(refreshes).toEqual([true]);
    await server.close();
  });

  it('generates route candidates from a text seed, and refuses a bad request', async () => {
    const { server } = await createServer();
    const generate = (payload: object) =>
      server.inject({
        method: 'POST',
        url: ApiPath.generatorCandidates,
        headers: { ...headers, [ApiHeader.sessionToken]: token },
        payload,
      });
    const request = {
      topology: 'point-to-point',
      departure: 'XA',
      destination: 'XC',
      stops: 1,
      aircraftClass: 'light-piston',
      seed: 'test',
      plannedAt: '2027-06-15T06:00:00Z',
    };
    const first = await generate(request);
    expect(first.statusCode).toBe(200);
    const result = first.json<GeneratorResult>();
    expect(result.request.seed).toBe(seedFromText('test'));
    expect(result.request.plannedAt).toBe('2027-06-15T06:00:00.000Z');
    expect(result.candidates[0]?.airports.map((airport) => airport.ident)).toEqual([
      'XA',
      'XB',
      'XC',
    ]);
    // The same seed and time give the same candidates (the provenance has its own time).
    const again = (await generate(request)).json<GeneratorResult>();
    expect(again.candidates).toEqual(result.candidates);
    expect(again.request).toEqual(result.request);
    expect((await generate({ ...request, aircraftClass: 'balloon' })).statusCode).toBe(400);
    expect((await generate({ ...request, plannedAt: 'tomorrow' })).statusCode).toBe(400);
    await server.close();
  });

  it('keeps the score weights in the settings and orders new routes by them', async () => {
    let weights: ScoreWeights = {};
    const { server } = await createServer({
      scoreWeights: {
        get: () => weights,
        set: async (next) => {
          weights = next;
        },
      },
    });
    const write = { ...headers, [ApiHeader.sessionToken]: token };
    const put = (body: unknown) =>
      server.inject({
        method: 'PUT',
        url: ApiPath.settingsScoreWeights,
        headers: write,
        payload: body as object,
      });
    expect((await server.inject({ url: ApiPath.settingsScoreWeights, headers })).json()).toEqual({
      weights: {},
    });
    expect((await put({ weights: { scenery: 3, spread: 0 } })).json()).toEqual({
      weights: { scenery: 3, spread: 0 },
    });
    expect((await put({ weights: { scenery: 9 } })).statusCode).toBe(400);
    const allOff = {
      legFit: 0,
      variety: 0,
      scenery: 0,
      gaSuitability: 0,
      alternates: 0,
      spread: 0,
      daylight: 0,
    };
    expect((await put({ weights: allOff })).statusCode).toBe(400);
    expect(weights).toEqual({ scenery: 3, spread: 0 });

    const generated = await server.inject({
      method: 'POST',
      url: ApiPath.generatorCandidates,
      headers: write,
      payload: {
        topology: 'point-to-point',
        departure: 'XA',
        destination: 'XC',
        stops: 1,
        aircraftClass: 'light-piston',
        seed: 'test',
      },
    });
    // The request that comes back carries the weights, so a saved tour keeps them.
    expect(generated.json<GeneratorResult>().request.scoreWeights).toEqual({
      scenery: 3,
      spread: 0,
    });
    expect((await put({ weights: {} })).json()).toEqual({ weights: {} });
    await server.close();
  });

  it('keeps the openAIP key on the server: the page only learns whether there is one', async () => {
    let key: string | null = null;
    const { server } = await createServer({
      sources: {
        settings: () => ({ openAipKey: key !== null }),
        setOpenAipKey: async (next) => {
          key = next;
        },
      },
    });
    const put = (body: unknown) =>
      server.inject({
        method: 'PUT',
        url: ApiPath.settingsOpenAipKey,
        headers: { ...headers, [ApiHeader.sessionToken]: token },
        payload: body as object,
      });
    expect((await put({ key: ' abc123 ' })).json()).toEqual({ openAipKey: true });
    expect(key).toBe('abc123');
    expect((await put({ key: 'two words' })).statusCode).toBe(400);
    expect((await server.inject({ url: ApiPath.settingsSources, headers })).json()).toEqual({
      openAipKey: true,
    });
    expect((await put({ key: null })).json()).toEqual({ openAipKey: false });
    await server.close();
  });

  it('keeps another X-Plane folder only when it holds an X-Plane', async () => {
    const saved: unknown[] = [];
    const { server } = await createServer({
      paths: {
        settings: async () => ({
          logbook: null,
          aircraftProfiles: null,
          logbookRead: null,
          logbookFiles: 0,
          aircraftProfilesFound: false,
          xplane: null,
          xplaneInUse: null,
        }),
        set: async (paths) => {
          saved.push(paths);
        },
        pick: async () => null,
        isXPlaneFolder: async (folder) => folder === 'D:/X-Plane 12',
      },
    });
    const put = (body: unknown) =>
      server.inject({
        method: 'PUT',
        url: ApiPath.settingsPaths,
        headers: { ...headers, [ApiHeader.sessionToken]: token },
        payload: body as object,
      });
    const paths = { logbook: null, aircraftProfiles: null };
    expect((await put({ ...paths, xplane: 'D:/Games' })).statusCode).toBe(400);
    expect((await put({ ...paths, xplane: 'D:/X-Plane 12' })).statusCode).toBe(200);
    expect((await put(paths)).statusCode).toBe(200);
    expect(saved).toEqual([{ ...paths, xplane: 'D:/X-Plane 12' }, paths]);
    await server.close();
  });

  it('gives the TAFs of known airports only, many at once', async () => {
    const asked: string[][] = [];
    const { server } = await createServer({
      tafs: async (airports) => {
        asked.push(airports.map((airport) => airport.ident));
        return Object.fromEntries(airports.map((airport) => [airport.ident, null]));
      },
    });
    const idents = ['UKKK', 'XXXX', ...Array.from({ length: 60 }, () => 'UKKK')].join(',');
    const answer = await server.inject({ url: `${ApiPath.taf}?idents=${idents}`, headers });
    expect(answer.json()).toEqual({ UKKK: null });
    expect(asked).toEqual([['UKKK']]);
    await server.close();
  });

  it('looks up the ground along the points a leg passes', async () => {
    const asked: unknown[] = [];
    const { server } = await createServer({
      legTerrain: async (leg) => {
        asked.push(leg.via);
        return null;
      },
    });
    const get = (query: string) =>
      server.inject({ url: `${ApiPath.legTerrain}?from=UKKK&to=UKKK${query}`, headers });
    expect((await get('')).statusCode).toBe(200);
    expect((await get('&via=55.1,-162.35;55.2,-162')).statusCode).toBe(200);
    expect(asked).toEqual([
      [],
      [
        { latitude: 55.1, longitude: -162.35 },
        { latitude: 55.2, longitude: -162 },
      ],
    ]);
    for (const bad of ['91,0', '55', 'a,b', '55,', '55,1,2'])
      expect((await get(`&via=${bad}`)).statusCode).toBe(400);
    await server.close();
  });

  it('looks up the sights and reporting points of a leg between known airports', async () => {
    const asked: string[] = [];
    const { server } = await createServer({
      legSights: async (leg, language) => {
        asked.push(`${leg.from.ident}-${leg.to.ident} ${language}`);
        return [];
      },
      legReportingPoints: async () => ({ source: 'no-key', points: [] }),
    });
    const sights = await server.inject({
      url: `${ApiPath.legSights}?from=UKKK&to=UKKK&language=uk`,
      headers,
    });
    expect(sights.json()).toEqual([]);
    expect(asked).toEqual(['UKKK-UKKK uk']);
    const unknown = await server.inject({ url: `${ApiPath.legSights}?from=UKKK&to=XXXX`, headers });
    expect(unknown.statusCode).toBe(404);
    const points = await server.inject({
      url: `${ApiPath.legReportingPoints}?from=UKKK&to=UKKK`,
      headers,
    });
    expect(points.json()).toEqual({ source: 'no-key', points: [] });
    await server.close();
  });
});
