import { describe, expect, it } from 'vitest';
import { BriefingFactField, briefingFact, briefingFactIdents } from '../briefing-facts';

describe('briefing facts', () => {
  it('finds each airport a text refers to once, in capitals', () => {
    expect(
      briefingFactIdents(
        '{{zzaa}} then {{ ZZBB runways }}, {{ZZAA frequencies}} and {{ZZCC wind}}',
      ),
    ).toEqual(['ZZAA', 'ZZBB']);
    expect(briefingFactIdents('No references here, {single}.')).toEqual([]);
  });

  it('takes the name when no field is given', () => {
    expect(briefingFact('zzaa', undefined)).toEqual({
      ident: 'ZZAA',
      field: BriefingFactField.name,
    });
  });
});
