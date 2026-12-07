/**
 * Airport facts in briefings (plan, Phase 3, "database facts as live
 * references"): the author writes a reference instead of the fact, and the
 * reader's application fills it in from its own airport database when the
 * briefing is shown. A changed runway or frequency is then right in every
 * copy of the tour, and the text never states a fact the database lacks.
 *
 *   {{UKLL}}               the airport's name and ident
 *   {{UKLL elevation}}     its field elevation
 *   {{UKLL runways}}       its runways: name, length, width, surface
 *   {{UKLL frequencies}}   its radio frequencies
 */

export const BriefingFactField = {
  name: 'name',
  elevation: 'elevation',
  runways: 'runways',
  frequencies: 'frequencies',
} as const;
export type BriefingFactField = (typeof BriefingFactField)[keyof typeof BriefingFactField];

/**
 * One reference, as a regular expression source: group 1 the ident,
 * group 2 the field (absent: the name). Idents are 2 to 8 letters and
 * digits, as in X-Plane's apt.dat.
 */
export const BriefingFactSource = `\\{\\{\\s*([A-Za-z0-9]{2,8})(?:\\s+(${Object.values(
  BriefingFactField,
).join('|')}))?\\s*\\}\\}`;

export interface BriefingFactReference {
  readonly ident: string;
  readonly field: BriefingFactField;
}

/** The reference a match of BriefingFactSource stands for. */
export function briefingFact(ident: string, field: string | undefined): BriefingFactReference {
  return {
    ident: ident.toUpperCase(),
    field: (field as BriefingFactField | undefined) ?? BriefingFactField.name,
  };
}

/** Every airport a text refers to, once each, in order. */
export function briefingFactIdents(text: string): string[] {
  const idents = [...text.matchAll(new RegExp(BriefingFactSource, 'g'))].map(
    (match) => briefingFact(match[1] ?? '', match[2]).ident,
  );
  return [...new Set(idents)];
}
