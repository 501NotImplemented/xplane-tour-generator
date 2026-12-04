/**
 * Military airfields (M3 finding: Ramstein, Büchel and other air bases came
 * up as stops and alternates). Neither apt.dat nor OurAirports flags them,
 * so the rule reads what is there:
 *
 * - names and OurAirports keywords: "Air Base", "Army Airfield", "RAF …",
 *   "Naval Air Station", "Fliegerhorst", "авіабаза" and the like;
 * - Germany's ET** location indicators, which ICAO assigns to military
 *   aerodromes there (ETSI Manching has a civil-looking name).
 *
 * Joint civil-military airports whose name is civil (Köln/Bonn) stay civil.
 * A rule, not data: the user can allow military airfields per request.
 */

const MilitaryWords: readonly RegExp[] = [
  /\bair\s?base\b/i,
  /\bair force\b/i,
  /\bAFB\b/,
  /\bARB\b/,
  /\bair national guard\b/i,
  /\bjoint base\b/i,
  /\barmy\b/i,
  /\bnaval\b/i,
  /\bNAS\b/,
  /\bNAF\b/,
  /\bmarine corps\b/i,
  /\bMCAS\b/,
  /\bRAF\b/,
  /\bRNAS\b/,
  /\bmilitary\b/i,
  /milit[aä]r/i,
  /\bfliegerhorst\b/i,
  /\bheeresflugplatz\b/i,
  /\bbase a[ée]rienne\b/i,
  /\bbase a[ée]rea\b/i,
  /\baeroporto militare\b/i,
  /військов/i,
  /авіабаз/i,
  /военн/i,
  /авиабаз/i,
];

/** Germany: ICAO location indicators ET** are military aerodromes. */
const MilitaryIdent = /^ET[A-Z]{2}$/;

export function isMilitaryAirfield(
  ident: string,
  texts: readonly (string | null | undefined)[],
): boolean {
  if (MilitaryIdent.test(ident)) return true;
  return texts.some(
    (text) => text !== null && text !== undefined && MilitaryWords.some((word) => word.test(text)),
  );
}
