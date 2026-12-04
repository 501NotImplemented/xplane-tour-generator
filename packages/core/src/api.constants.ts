/**
 * The contract between the local server and its clients (the UI page, later
 * the CLI, the MCP server and the X-Plane plugin): paths, header names and
 * event names, declared once so both sides cannot drift apart.
 */
import type { LocaleIssue } from './i18n/locale-validation';

export const ApiPath = {
  health: '/api/health',
  events: '/api/events',
  instanceOpenWindow: '/api/instance/open-window',
  settingsUiLanguage: '/api/settings/ui-language',
  i18nLocales: '/api/i18n/locales',
  i18nResources: '/api/i18n/resources/:locale/:namespace',
  i18nReload: '/api/i18n/reload',
  xplaneStatus: '/api/xplane/status',
  airportSearch: '/api/airports/search',
  airport: '/api/airports/:ident',
  airportDatabase: '/api/airport-database',
  airportDatabaseRefresh: '/api/airport-database/refresh',
  countries: '/api/countries',
  airportMap: '/api/airport-map',
  ourAirportsUpdate: '/api/airport-database/ourairports-update',
  generatorCandidates: '/api/generator/candidates',
  tours: '/api/tours',
  tourImport: '/api/tours/import',
  tour: '/api/tours/:id',
  tourEdits: '/api/tours/:id/edits',
  tourCopy: '/api/tours/:id/copy',
  tourFms: '/api/tours/:id/fms',
  tourPackage: '/api/tours/:id/package',
} as const;

/** Path of one tour, or of an operation on it (`ApiPath.tourEdits`, …). */
export function tourPath(id: string, path: string = ApiPath.tour): string {
  return path.replace(':id', encodeURIComponent(id));
}

/** Path of one airport's details. */
export function airportPath(ident: string): string {
  return ApiPath.airport.replace(':ident', encodeURIComponent(ident));
}

/** Builds the concrete path of a namespace file for i18next's HTTP loading. */
export function i18nResourcesPath(locale: string, namespace: string): string {
  return ApiPath.i18nResources
    .replace(':locale', encodeURIComponent(locale))
    .replace(':namespace', encodeURIComponent(namespace));
}

export const ApiHeader = {
  /** Per-session token required for every request that changes state. */
  sessionToken: 'x-xtour-session-token',
} as const;

/** URL fragment parameter that hands the session token to the UI window. */
export const SessionTokenFragmentParameter = 'token';

/** Server-sent events pushed to connected UI pages. */
export const ServerEvent = {
  hello: 'hello',
  localesReloaded: 'locales-reloaded',
  uiLanguageChanged: 'ui-language-changed',
  xplaneStatus: 'xplane-status',
  airportDatabase: 'airport-database',
} as const;
export type ServerEvent = (typeof ServerEvent)[keyof typeof ServerEvent];

export interface HealthResponse {
  readonly application: string;
  readonly version: string;
  readonly uptimeSeconds: number;
  readonly uiLanguage: string;
}

export interface LocaleSummary {
  readonly locale: string;
  readonly builtIn: boolean;
  /** Whether a user folder adds to or overrides this locale. */
  readonly userOverrides: boolean;
  /** Share of source keys this locale translates, 0 to 1. */
  readonly coverage: number;
}

export interface LocalesResponse {
  readonly sourceLocale: string;
  readonly locales: readonly LocaleSummary[];
  readonly issues: readonly LocaleIssue[];
}

/** State of the link to the X-Plane plugin, as the UI shows it. */
export interface XPlaneLinkStatus {
  readonly installationPath: string | null;
  readonly pluginInstalled: boolean;
  readonly connected: boolean;
  readonly pluginVersion: string | null;
  /** X-Plane version as reported by the SDK, e.g. 12441 (12.4.4 release 1). */
  readonly xplaneVersion: number | null;
  /** Latest telemetry sample: field name → value (see the dataref registry). */
  readonly lastTelemetry: Readonly<Record<string, number>> | null;
}
