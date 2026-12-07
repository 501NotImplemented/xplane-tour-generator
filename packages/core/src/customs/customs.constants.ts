/**
 * The data of the "Clear customs at the border" rule (plan, section 22,
 * "Border crossing through an airport of entry").
 *
 * - Schengen members, with the date their air borders opened: a flight
 *   between two members on that date needs no border control.
 * - Airports of entry: aerodromes where an international flight may clear
 *   customs and border control, by country, each list with its source. No
 *   open global dataset has them; each country's AIP does (GEN 1.2, AD 1.1,
 *   AD 1.3). A country not listed here is not covered: the rule says so
 *   rather than guessing. Never add an airport without a source.
 */

/** ISO 3166-1 alpha-2 → the day internal air border checks ended, YYYY-MM-DD. */
export const SchengenAirBorders: Readonly<Record<string, string>> = {
  AT: '1997-12-01',
  BE: '1995-03-26',
  BG: '2024-03-31',
  CH: '2009-03-29',
  CZ: '2008-03-30',
  DE: '1995-03-26',
  DK: '2001-03-25',
  EE: '2008-03-30',
  ES: '1995-03-26',
  FI: '2001-03-25',
  FR: '1995-03-26',
  GR: '2000-03-26',
  HR: '2023-03-26',
  HU: '2008-03-30',
  IS: '2001-03-25',
  IT: '1997-10-26',
  LI: '2011-12-19',
  LT: '2008-03-30',
  LU: '1995-03-26',
  LV: '2008-03-30',
  MT: '2008-03-30',
  NL: '1995-03-26',
  NO: '2001-03-25',
  PL: '2008-03-30',
  PT: '1995-03-26',
  RO: '2024-03-31',
  SE: '2001-03-25',
  SI: '2008-03-30',
  SK: '2008-03-30',
};

export interface EntryAirport {
  readonly ident: string;
  readonly name: string;
}

/** The airports of entry of one country, as one source lists them. */
export interface CustomsCountry {
  /** ISO 3166-1 alpha-2 */
  readonly country: string;
  /** What the list comes from: the AIP section and its date or AIRAC. */
  readonly source: string;
  readonly sourceUrl: string;
  /** When the list was last checked against the source, YYYY-MM-DD. */
  readonly checkedOn: string;
  /** Anything a pilot should know (prior notice, a list from before a closure). */
  readonly note?: string;
  readonly airports: readonly EntryAirport[];
}

const Checked = '2026-12-07';

const airports = (list: readonly (readonly [string, string])[]): EntryAirport[] =>
  list.map(([ident, name]) => ({ ident, name }));

/**
 * Countries with a list, Ukraine and its neighbours first. Codes come from
 * the source, except where the note says OurAirports' `icao_code`.
 */
export const CustomsCountries: readonly CustomsCountry[] = [
  {
    country: 'UA',
    source:
      'State Border Guard Service of Ukraine, list of air border crossing points (pre-war page, archived 2021-11-30); ICAO codes from OurAirports',
    sourceUrl:
      'http://web.archive.org/web/20211130001614/https://old.dpsu.gov.ua/ua//perelik-punktiv-propusku/',
    checkedOn: Checked,
    note: 'The airspace has been closed to civil flights since 2022-02-24: the list is the one from before, for the simulator. Military airfields of the list are left out.',
    airports: airports([
      ['UKBB', 'Kyiv Boryspil'],
      ['UKKK', 'Kyiv Zhuliany'],
      ['UKLL', 'Lviv'],
      ['UKOO', 'Odesa'],
      ['UKHH', 'Kharkiv'],
      ['UKDD', 'Dnipro'],
      ['UKDE', 'Zaporizhzhia'],
      ['UKLU', 'Uzhhorod'],
      ['UKLN', 'Chernivtsi'],
      ['UKLI', 'Ivano-Frankivsk'],
      ['UKLT', 'Ternopil'],
      ['UKLH', 'Khmelnytskyi'],
      ['UKLR', 'Rivne'],
      ['UKWW', 'Vinnytsia'],
      ['UKON', 'Mykolaiv'],
      ['UKOH', 'Kherson'],
      ['UKDR', 'Kryvyi Rih'],
      ['UKHS', 'Sumy'],
      ['UKKV', 'Zhytomyr'],
      ['UKKE', 'Cherkasy'],
      ['UKHP', 'Poltava'],
    ]),
  },
  {
    country: 'PL',
    source: 'AIP Poland, AD 1.3 and GEN 1.2 (AIRAC AMDT 12/26, effective 2026-11-26)',
    sourceUrl:
      'https://docs.pansa.pl/ais/eaipifr/AIRAC%20AMDT%2012-26_2026_11_26/eAIP/AD%201.3-en-GB.html',
    checkedOn: Checked,
    airports: airports([
      ['EPWA', 'Warszawa Chopin'],
      ['EPMO', 'Warszawa/Modlin'],
      ['EPRA', 'Warszawa-Radom'],
      ['EPKK', 'Kraków/Balice'],
      ['EPKT', 'Katowice-Pyrzowice'],
      ['EPGD', 'Gdańsk'],
      ['EPPO', 'Poznań/Ławica'],
      ['EPWR', 'Wrocław'],
      ['EPLL', 'Łódź'],
      ['EPLB', 'Lublin'],
      ['EPRZ', 'Rzeszów-Jasionka'],
      ['EPSC', 'Szczecin/Goleniów'],
      ['EPBY', 'Bydgoszcz'],
      ['EPSY', 'Olsztyn-Mazury'],
      ['EPZG', 'Zielona Góra/Babimost'],
    ]),
  },
  {
    country: 'SK',
    source: 'AIP Slovakia, GEN 1.2 and AD 1.3 (AIRAC 11/26, effective 2026-11-26)',
    sourceUrl: 'https://aim.lps.sk/web/eAIP_SR/AIP_SR_EFF_26NOV2026_amdt/html/LZ-AD-1.3-en-SK.html',
    checkedOn: Checked,
    note: 'Customs at Piešťany, Žilina, Nitra, Prievidza and Jasná on prior request.',
    airports: airports([
      ['LZIB', 'Bratislava'],
      ['LZKZ', 'Košice'],
      ['LZTT', 'Poprad-Tatry'],
      ['LZPP', 'Piešťany'],
      ['LZZI', 'Žilina'],
      ['LZNI', 'Nitra'],
      ['LZPE', 'Prievidza'],
      ['LZJS', 'Jasná'],
    ]),
  },
  {
    country: 'HU',
    source: 'AIP Hungary, AD 1.1 and AD 1.3 (AIRAC AMDT 007/2026, effective 2026-11-26)',
    sourceUrl:
      'https://ais-en.hungarocontrol.hu/aip/2026-11-26/2026-11-26-AIRAC/html/eAIP/LH-AD-1.1-en-HU.html',
    checkedOn: Checked,
    note: 'Customs aerodromes other than Budapest need prior notice to the aerodrome operator.',
    airports: airports([
      ['LHBP', 'Budapest Liszt Ferenc'],
      ['LHDC', 'Debrecen'],
      ['LHSM', 'Hévíz-Balaton'],
      ['LHBC', 'Békéscsaba'],
      ['LHPR', 'Győr-Pér'],
      ['LHPP', 'Pécs-Pogány'],
      ['LHUD', 'Szeged'],
      ['LHNY', 'Nyíregyháza'],
    ]),
  },
  {
    country: 'RO',
    source: 'AIP Romania, AD 1.3 (issue of 2026-11-26): aerodromes INTL',
    sourceUrl: 'https://www.aisro.ro/aip/2026-11-26/DOCS/AIP/AD/AD1/LR_AD_1_3_en.pdf',
    checkedOn: Checked,
    note: 'Aerodromes open to international traffic only in certain circumstances, (INTL) in the AIP, are left out.',
    airports: airports([
      ['LROP', 'București Henri Coandă'],
      ['LRBS', 'București Băneasa'],
      ['LRCL', 'Cluj-Napoca'],
      ['LRTR', 'Timișoara'],
      ['LRIA', 'Iași'],
      ['LRSB', 'Sibiu'],
      ['LRCK', 'Constanța Mihail Kogălniceanu'],
      ['LRTM', 'Târgu Mureș'],
      ['LRAR', 'Arad'],
      ['LRBV', 'Brașov-Ghimbav'],
    ]),
  },
  {
    country: 'MD',
    source:
      'Border Police of Moldova, list of active border crossing points (2020); ICAO codes from OurAirports',
    sourceUrl: 'https://border.gov.md/files/images/docs/2020/Lista%20PTF%20active%201.pdf',
    checkedOn: Checked,
    note: 'The AIP could not be read; Cahul is only in a draft decision and is left out.',
    airports: airports([
      ['LUKK', 'Chișinău'],
      ['LUBL', 'Bălți-Leadoveni'],
      ['LUBM', 'Mărculești'],
    ]),
  },
];
