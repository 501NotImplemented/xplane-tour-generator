/**
 * The UI's access to the local server.
 *
 * The server hands the session token to this window in the URL fragment
 * (`#token=…`), which never travels over the network. It is kept in session
 * storage, so a reload keeps working, and removed from the address so it does
 * not end up in bookmarks or screenshots. Every state-changing request sends
 * it back in a header (plan, section 15).
 */
import {
  ApiHeader,
  ApiPath,
  SessionTokenFragmentParameter,
  type AirportDatabaseStatus,
  type AirportSummary,
  type HealthResponse,
  type LocalesResponse,
  airportMapUrl,
  airportPath,
  airportSearchUrl,
  type AirportDetail,
  type AirportMapPoint,
  type AirportSearchFilters,
  type CountrySummary,
  type GeneratorRequest,
  type GeneratorResult,
} from '@xtour/core';
import { markSessionExpired } from './session';

const TokenStorageKey = 'xtour.sessionToken';
/** The server's answer to a missing or wrong session token. */
const HttpForbidden = 403;
const HttpNotFound = 404;

export function captureSessionToken(): void {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get(SessionTokenFragmentParameter);
  if (token !== null) {
    sessionStorage.setItem(TokenStorageKey, token);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

function writeHeaders(): HeadersInit {
  const token = sessionStorage.getItem(TokenStorageKey) ?? '';
  return { [ApiHeader.sessionToken]: token, 'content-type': 'application/json' };
}

async function expectOk(response: Response): Promise<Response> {
  if (response.status === HttpForbidden) markSessionExpired();
  if (!response.ok) throw new Error(`${response.url}: HTTP ${response.status}`);
  return response;
}

export const api = {
  health: async (): Promise<HealthResponse> =>
    (await expectOk(await fetch(ApiPath.health))).json() as Promise<HealthResponse>,

  locales: async (): Promise<LocalesResponse> =>
    (await expectOk(await fetch(ApiPath.i18nLocales))).json() as Promise<LocalesResponse>,

  setUiLanguage: async (language: string): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.settingsUiLanguage, {
        method: 'PUT',
        headers: writeHeaders(),
        body: JSON.stringify({ language }),
      }),
    );
  },

  reloadTranslations: async (): Promise<void> => {
    await expectOk(await fetch(ApiPath.i18nReload, { method: 'POST', headers: writeHeaders() }));
  },

  airportDatabase: async (): Promise<AirportDatabaseStatus> =>
    (await expectOk(await fetch(ApiPath.airportDatabase))).json() as Promise<AirportDatabaseStatus>,

  /** Starts a refresh; progress arrives as `airport-database` events. */
  refreshAirportDatabase: async (): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.airportDatabaseRefresh, {
        method: 'POST',
        headers: writeHeaders(),
        body: '{}',
      }),
    );
  },

  /** Downloads a new OurAirports snapshot, then refreshes; progress arrives as events. */
  updateOurAirports: async (): Promise<void> => {
    await expectOk(
      await fetch(ApiPath.ourAirportsUpdate, {
        method: 'POST',
        headers: writeHeaders(),
        body: '{}',
      }),
    );
  },

  /** Every airport that passes the filters, for the map. */
  airportMap: async (
    filters: AirportSearchFilters,
    signal?: AbortSignal,
  ): Promise<AirportMapPoint[]> => {
    const init: RequestInit = signal === undefined ? {} : { signal };
    return (await expectOk(await fetch(airportMapUrl(filters), init))).json() as Promise<
      AirportMapPoint[]
    >;
  },

  /** One airport with its details, or undefined when there is none. */
  airport: async (ident: string): Promise<AirportDetail | undefined> => {
    const response = await fetch(airportPath(ident));
    if (response.status === HttpNotFound) return undefined;
    return (await expectOk(response)).json() as Promise<AirportDetail>;
  },

  countries: async (): Promise<CountrySummary[]> =>
    (await expectOk(await fetch(ApiPath.countries))).json() as Promise<CountrySummary[]>,

  searchAirports: async (
    query: string,
    filters: AirportSearchFilters,
    signal?: AbortSignal,
  ): Promise<AirportSummary[]> => {
    const url = airportSearchUrl(query, filters);
    const init: RequestInit = signal === undefined ? {} : { signal };
    return (await expectOk(await fetch(url, init))).json() as Promise<AirportSummary[]>;
  },

  /** Route candidates for the request; the seed may be text, or left out for a new one. */
  generateRoutes: async (
    request: Omit<GeneratorRequest, 'seed'> & { readonly seed?: number | string },
  ): Promise<GeneratorResult> =>
    (
      await expectOk(
        await fetch(ApiPath.generatorCandidates, {
          method: 'POST',
          headers: writeHeaders(),
          body: JSON.stringify(request),
        }),
      )
    ).json() as Promise<GeneratorResult>,

  events: (): EventSource => new EventSource(ApiPath.events),
};
