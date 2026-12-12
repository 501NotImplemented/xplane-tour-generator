/**
 * Countries named in English by the airline data (OpenFlights writes
 * "Russian Federation", "Congo (Kinshasa)", "Cote d'Ivoire"…), turned into
 * ISO 3166 codes so the UI can name them in its own language.
 */

/** Names Intl does not give in English, after `normalCountryName`. */
const CountryAliases: Readonly<Record<string, string>> = {
  burma: 'MM',
  myanmar: 'MM',
  'canadian territories': 'CA',
  'congo brazzaville': 'CG',
  'republic of the congo': 'CG',
  'congo kinshasa': 'CD',
  'democratic republic of congo': 'CD',
  'democratic republic of the congo': 'CD',
  'cote d ivoire': 'CI',
  'ivory coast': 'CI',
  'czech republic': 'CZ',
  'democratic people s republic of korea': 'KP',
  'north korea': 'KP',
  'republic of korea': 'KR',
  'south korea': 'KR',
  'hong kong': 'HK',
  'hong kong sar of china': 'HK',
  'lao peoples democratic republic': 'LA',
  laos: 'LA',
  macao: 'MO',
  macau: 'MO',
  macedonia: 'MK',
  netherland: 'NL',
  reunion: 'RE',
  russia: 'RU',
  'russian federation': 'RU',
  'sao tome and principe': 'ST',
  'somali republic': 'SO',
  swaziland: 'SZ',
  'syrian arab republic': 'SY',
  turkey: 'TR',
  turkiye: 'TR',
  'united states of america': 'US',
  usa: 'US',
};

/** Lower case, no accents, "&" as "and", "St." as "Saint", punctuation as spaces. */
export function normalCountryName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/gu, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\bst\b/gu, 'saint')
    .trim()
    .replace(/\s+/gu, ' ');
}

/** Intl's region names by language; null for a language Intl refuses. */
const displayNames = new Map<string, Intl.DisplayNames | null>();

let englishCodes: Map<string, string> | undefined;
const englishNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

/** Every two-letter region Intl names in English, by its normal name. */
function codesByEnglishName(): Map<string, string> {
  if (englishCodes !== undefined) return englishCodes;
  englishCodes = new Map();
  const names = englishNames;
  const A = 'A'.charCodeAt(0);
  const letters = 26;
  for (let first = 0; first < letters; first += 1) {
    for (let second = 0; second < letters; second += 1) {
      const code = String.fromCharCode(A + first, A + second);
      let name: string | undefined;
      try {
        name = names.of(code);
      } catch {
        name = undefined;
      }
      const key = name === undefined ? undefined : normalCountryName(name);
      // The first code keeps a name: GB, not its alias UK.
      if (key !== undefined && name !== code && !englishCodes.has(key)) englishCodes.set(key, code);
    }
  }
  for (const [alias, code] of Object.entries(CountryAliases)) englishCodes.set(alias, code);
  return englishCodes;
}

/** The ISO code of a country named in English; undefined when it is no known country. */
export function countryCodeOfName(name: string): string | undefined {
  return codesByEnglishName().get(normalCountryName(name));
}

/**
 * A country named in English, named in the language instead (Intl knows
 * them all); the name as given when it is no known country.
 */
export function localCountryName(name: string, language: string): string {
  const code = countryCodeOfName(name);
  if (code === undefined) return name;
  let names = displayNames.get(language);
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames([language], { type: 'region', fallback: 'none' });
    } catch {
      names = null;
    }
    displayNames.set(language, names);
  }
  return names?.of(code) ?? name;
}

/** The one English name of a country however the data spells it ("Russian Federation" → "Russia"). */
export function englishCountryName(name: string): string {
  return localCountryName(name, 'en');
}

/** A country's English name by its ISO code; the code when Intl knows none. */
export function englishNameOfCountryCode(code: string): string {
  try {
    return englishNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}
