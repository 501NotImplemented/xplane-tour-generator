/**
 * Where to find an airport's charts. Charts are official documents, so
 * the application only points to real sources and never draws or invents
 * one:
 *
 * - ChartFox (chartfox.org/<ICAO>): free charts gathered for flight
 *   simulation; viewing needs a free VATSIM account. Only for ICAO codes.
 * - The country's official AIP, where its start page is known. Each
 *   address below was opened and checked on 2026-12-05; whether the AIP
 *   has charts for a small airfield is not known in advance, so the link
 *   is offered as a place to look.
 * - EUROCONTROL's EAD Basic: the AIPs of the ECAC states in one place;
 *   viewing needs a free EAD account. Checked 2026-12-12.
 */
import type { AirportSummary } from './airport';

export const ChartAccess = {
  free: 'free',
  /** A free account is needed (ChartFox: VATSIM). */
  account: 'account',
  /** A free account with the publisher itself (EUROCONTROL EAD). */
  registration: 'registration',
  /** Paid subscription (e.g. the AIP of Ukraine). */
  subscription: 'subscription',
} as const;
export type ChartAccess = (typeof ChartAccess)[keyof typeof ChartAccess];

export const ChartSourceKind = { chartfox: 'chartfox', aip: 'aip', ead: 'ead' } as const;
export type ChartSourceKind = (typeof ChartSourceKind)[keyof typeof ChartSourceKind];

export interface ChartLink {
  readonly kind: ChartSourceKind;
  /** Who publishes it, as they call themselves. */
  readonly provider: string;
  readonly url: string;
  readonly access: ChartAccess;
}

interface AipSource {
  readonly provider: string;
  readonly url: string;
  readonly access: ChartAccess;
}

/** Official AIP start pages by ISO 3166-1 alpha-2 country, checked 2026-12-05. */
export const AipSources: Readonly<Record<string, readonly AipSource[]>> = {
  AT: [{ provider: 'Austro Control eAIP', url: 'https://eaip.austrocontrol.at/', access: 'free' }],
  CZ: [{ provider: 'ŘLP ČR AIM', url: 'https://aim.rlp.cz/', access: 'free' }],
  DE: [
    { provider: 'DFS AIP VFR', url: 'https://aip.dfs.de/BasicVFR/', access: 'free' },
    { provider: 'DFS AIP IFR', url: 'https://aip.dfs.de/BasicIFR/', access: 'free' },
  ],
  FR: [
    {
      provider: 'SIA eAIP',
      url: 'https://www.sia.aviation-civile.gouv.fr/vaip',
      access: 'free',
    },
  ],
  PL: [
    {
      provider: 'PANSA AIP Polska',
      url: 'https://ais.pansa.pl/publikacje/aip-polska/',
      access: 'free',
    },
  ],
  UA: [{ provider: 'AIS of Ukraine', url: 'https://www.aisukraine.net/', access: 'subscription' }],
  US: [
    {
      provider: 'FAA d-TPP',
      url: 'https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dtpp/search/',
      access: 'free',
    },
  ],
};

/** EUROCONTROL's European AIS Database, open to anyone with a free account. */
export const EadBasic = {
  provider: 'EUROCONTROL EAD',
  url: 'https://www.ead.eurocontrol.int/cms-eadbasic/opencms/en/login/ead-basic/',
} as const;

/** ECAC states (ISO 3166-1 alpha-2), whose AIPs EAD Basic holds. */
export const EadCountries: ReadonlySet<string> = new Set([
  'AL',
  'AM',
  'AT',
  'AZ',
  'BA',
  'BE',
  'BG',
  'CH',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GB',
  'GE',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LT',
  'LU',
  'LV',
  'MC',
  'MD',
  'ME',
  'MK',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'RS',
  'SE',
  'SI',
  'SK',
  'SM',
  'TR',
  'UA',
]);

const IcaoCode = /^[A-Z]{4}$/;

/** The places to look for the airport's charts: ChartFox, the country's AIP, then EAD. */
export function chartLinks(
  airport: Pick<AirportSummary, 'ident' | 'icaoCode' | 'isoCountry'>,
): ChartLink[] {
  const icao = airport.icaoCode ?? (IcaoCode.test(airport.ident) ? airport.ident : null);
  const links: ChartLink[] = [];
  if (icao !== null && IcaoCode.test(icao)) {
    links.push({
      kind: ChartSourceKind.chartfox,
      provider: 'ChartFox',
      url: `https://chartfox.org/${icao}`,
      access: ChartAccess.account,
    });
  }
  const country = airport.isoCountry?.toUpperCase();
  for (const source of country === undefined ? [] : (AipSources[country] ?? [])) {
    links.push({ kind: ChartSourceKind.aip, ...source });
  }
  if (country !== undefined && EadCountries.has(country)) {
    links.push({ kind: ChartSourceKind.ead, ...EadBasic, access: ChartAccess.registration });
  }
  return links;
}
