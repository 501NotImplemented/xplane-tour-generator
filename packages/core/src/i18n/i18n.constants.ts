/**
 * The registry of translation keys.
 *
 * User-visible text never appears in code: components and the tray ask for a
 * key from this registry, and the locale files hold the text (plan, section 19).
 * Keeping every key as a typed constant means a renamed or deleted key is a
 * compile error, and a test checks that the English source locale defines
 * exactly the keys listed here.
 */

/** English is the source locale and the complete reference for every other one. */
export const SourceLocale = 'en';

/** Locales that ship inside the application. User folders may add more. */
export const BuiltInLocales = ['en', 'uk'] as const;

export const I18nNamespace = {
  common: 'common',
} as const;
export type I18nNamespace = (typeof I18nNamespace)[keyof typeof I18nNamespace];

export const AllI18nNamespaces: readonly I18nNamespace[] = Object.values(I18nNamespace);

/** Keys of the `common` namespace, as dotted paths into its JSON file. */
export const CommonKey = {
  appTagline: 'app.tagline',
  appSessionExpired: 'app.sessionExpired',
  statusServerRunning: 'status.serverRunning',
  statusVersion: 'status.version',
  statusUptime: 'status.uptime',
  settingsLanguage: 'settings.language',
  settingsReloadTranslations: 'settings.reloadTranslations',
  translationReportTitle: 'translationReport.title',
  translationReportClean: 'translationReport.clean',
  translationReportIssues: 'translationReport.issues',
  trayOpen: 'tray.open',
  trayRecording: 'tray.recording',
  trayQuit: 'tray.quit',
  trayTooltip: 'tray.tooltip',
  xplaneTitle: 'xplane.title',
  xplaneNotFound: 'xplane.notFound',
  xplanePluginNotInstalled: 'xplane.pluginNotInstalled',
  xplaneWaiting: 'xplane.waiting',
  xplaneConnected: 'xplane.connected',
  xplanePosition: 'xplane.position',
  airportsTitle: 'airports.title',
  airportsCount: 'airports.count',
  airportsImporting: 'airports.importing',
  airportsUnavailable: 'airports.unavailable',
  airportsFailed: 'airports.failed',
  airportsRefresh: 'airports.refresh',
  airportsRefreshHint: 'airports.refreshHint',
  airportsSearch: 'airports.search',
  airportsNoResults: 'airports.noResults',
  airportsClosed: 'airports.closed',
  airportsProgress: 'airports.progress',
  airportsInstalled: 'airports.installed',
  airportsLastRefresh: 'airports.lastRefresh',
  airportsFailedPacks: 'airports.failedPacks',
  airportsOurAirports: 'airports.ourAirports',
  mapTitle: 'map.title',
  mapLongestRunway: 'map.longestRunway',
  mapBaseMap: 'map.baseMap',
  mapBaseTopographic: 'map.baseTopographic',
  mapBaseSimple: 'map.baseSimple',
  mapLegendTitle: 'map.legendTitle',
  mapLegendAirport: 'map.legendAirport',
  mapLegendSeaplane: 'map.legendSeaplane',
  mapLegendHeliport: 'map.legendHeliport',
  mapLegendClosed: 'map.legendClosed',
  mapLegendInstalled: 'map.legendInstalled',
  mapLegendCluster: 'map.legendCluster',
  airportsOurAirportsUpdate: 'airports.ourAirportsUpdate',
  airportsOurAirportsDownloading: 'airports.ourAirportsDownloading',
  airportsOurAirportsFailed: 'airports.ourAirportsFailed',
  airportsScheduled: 'airports.scheduled',
  airportsKind: 'airports.kind',
  airportsKindAny: 'airports.kindAny',
  airportsKindLand: 'airports.kindLand',
  airportsKindSeaplane: 'airports.kindSeaplane',
  airportsKindHeliport: 'airports.kindHeliport',
  airportsSurface: 'airports.surface',
  airportsSurfaceAny: 'airports.surfaceAny',
  airportsSurfacePaved: 'airports.surfacePaved',
  airportsSurfaceUnpaved: 'airports.surfaceUnpaved',
  airportsSurfaceWater: 'airports.surfaceWater',
  airportsMinRunway: 'airports.minRunway',
  airportsMinRunwayAny: 'airports.minRunwayAny',
  airportsMinRunwayLength: 'airports.minRunwayLength',
  unitFeet: 'units.feet',
  unitMeters: 'units.meters',
  unitLength: 'units.length',
  unitSwitch: 'units.switch',
  airportsCountry: 'airports.country',
  airportsCountryAny: 'airports.countryAny',
  airportsCountryOption: 'airports.countryOption',
  airportsOpenOnly: 'airports.openOnly',
  airportsInstalledOnly: 'airports.installedOnly',
  airportsScheduledOnly: 'airports.scheduledOnly',
  generatorTitle: 'generator.title',
  generatorTopology: 'generator.topology',
  generatorTopologyPointToPoint: 'generator.topologyPointToPoint',
  generatorTopologyRadialLoop: 'generator.topologyRadialLoop',
  generatorDeparture: 'generator.departure',
  generatorDestination: 'generator.destination',
  generatorStops: 'generator.stops',
  generatorAircraft: 'generator.aircraft',
  generatorClassStol: 'generator.classStol',
  generatorClassLightPiston: 'generator.classLightPiston',
  generatorClassTurboprop: 'generator.classTurboprop',
  generatorClassRegionalTurboprop: 'generator.classRegionalTurboprop',
  generatorClassJet: 'generator.classJet',
  generatorSeed: 'generator.seed',
  generatorSeedHint: 'generator.seedHint',
  generatorAvoidHubs: 'generator.avoidHubs',
  generatorAllowClosed: 'generator.allowClosed',
  generatorSameCountry: 'generator.sameCountry',
  generatorGenerate: 'generator.generate',
  generatorGenerating: 'generator.generating',
  generatorSeedUsed: 'generator.seedUsed',
  generatorKeepSeed: 'generator.keepSeed',
  generatorSummary: 'generator.summary',
  generatorScore: 'generator.score',
  generatorScoreParts: 'generator.scoreParts',
  generatorLeg: 'generator.leg',
  generatorAlternates: 'generator.alternates',
  generatorNoAlternates: 'generator.noAlternates',
  generatorWarningNoAlternate: 'generator.warningNoAlternate',
  generatorWarningHubUsed: 'generator.warningHubUsed',
  generatorWarningClosed: 'generator.warningClosed',
  generatorProblemUnknownDeparture: 'generator.problemUnknownDeparture',
  generatorProblemUnknownDestination: 'generator.problemUnknownDestination',
  generatorProblemNoDestination: 'generator.problemNoDestination',
  generatorProblemDepartureUnsuitable: 'generator.problemDepartureUnsuitable',
  generatorProblemNoRoute: 'generator.problemNoRoute',
  generatorFailed: 'generator.failed',
} as const;
export type CommonKey = (typeof CommonKey)[keyof typeof CommonKey];

/** Every key the code uses, grouped by namespace. */
export const I18nKeysByNamespace: Readonly<Record<I18nNamespace, readonly string[]>> = {
  common: Object.values(CommonKey),
};
