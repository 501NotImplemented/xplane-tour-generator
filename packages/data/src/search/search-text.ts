/**
 * The form names and queries take for search, so that "Rørvik", "rorvik"
 * and "RØRVIK" match, and "Málaga" is found by "malaga".
 *
 * Unicode decomposition removes most accents from Latin letters (á → a). A few letters have
 * no decomposition (ø, ł, ß, æ ...) and are mapped by hand. Cyrillic and
 * other scripts are kept as they are, only lower-cased: matching "Київ"
 * with "Kyiv" needs alternative names (OurAirports, a later slice), not
 * transliteration guesses.
 */

/**
 * Accents are removed from Latin letters only. Elsewhere a mark can be a
 * letter of its own: Ukrainian ї and й decompose to і and и plus a mark.
 */
const MarksAfterLatinLetter = /(\p{Script=Latin})\p{M}+/gu;

const LettersWithoutDecomposition: Readonly<Record<string, string>> = {
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ł: 'l',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  þ: 'th',
  ı: 'i',
  ħ: 'h',
};
const LettersWithoutDecompositionPattern = new RegExp(
  `[${Object.keys(LettersWithoutDecomposition).join('')}]`,
  'gu',
);

/** Lower case, no accents, the hand-mapped letters replaced. */
export function foldForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(MarksAfterLatinLetter, '$1')
    .normalize('NFC')
    .replace(
      LettersWithoutDecompositionPattern,
      (letter) => LettersWithoutDecomposition[letter] ?? letter,
    );
}

/** Words of a folded text: letters and digits of any script. */
export function searchWords(text: string): string[] {
  return foldForSearch(text).match(/[\p{L}\p{N}]+/gu) ?? [];
}
