import { describe, expect, it } from 'vitest';
import { CheckCode, CheckSeverity } from '../../tour/tour-check';
import type { Tour } from '../../tour/tour-types';
import { catalogPackagePath, seriesSubmissionText, submissionText } from '../submission';

const tour = {
  id: 'tour-id',
  name: 'Коло над Гессеном',
  version: '1.0.2',
  author: { name: 'Pilot', source: 'user' },
  aircraft: { classId: 'light-piston' },
  stops: [
    { ident: 'EDFE', isoCountry: 'DE' },
    { ident: 'EDOV', isoCountry: 'DE' },
    { ident: 'EDFE', isoCountry: 'DE' },
  ],
  legs: [
    { from: 'EDFE', to: 'EDOV' },
    { from: 'EDOV', to: 'EDFE' },
  ],
  totals: { totalNm: 241.4, flightMinutes: 150 },
  briefings: { en: { title: '', text: 'Fly.' }, uk: { title: '', text: '' } },
  testFly: {
    startedAt: '2026-12-05T10:00:00Z',
    legs: [{ index: 0, from: 'EDFE', to: 'EDOV', outcome: 'completed' }],
  },
} as unknown as Tour;

describe('the pull request description', () => {
  it('puts the package under tours/ by the tour name', () => {
    expect(catalogPackagePath({ name: 'Hessen loop', id: 'x' })).toBe('tours/hessen-loop.xtour');
    expect(catalogPackagePath({ name: 'Коло над Гессеном', id: '5e6969db-4588' })).toBe(
      'tours/tour-5e6969db.xtour',
    );
  });

  it('tells the tour, its check and its test flights', () => {
    const text = submissionText(tour, [
      { code: CheckCode.noAlternates, severity: CheckSeverity.note, leg: 1 },
    ]);
    expect(text).toContain('## Коло над Гессеном (v1.0.2)');
    expect(text).toContain('- Route: EDFE EDOV EDFE');
    expect(text).toContain('- 2 legs, 241 NM, about 2.5 h of flying');
    expect(text).toContain('- Briefing languages: en');
    expect(text).toContain('- `no-alternates` (leg 2)');
    expect(text).toContain('- Leg 1 EDFE–EDOV: completed');
    expect(text).toContain('- [ ] I made this tour, or have the right to share it.');
  });
});

describe('the pull request description of a series', () => {
  it('lists every tour with its package and problems', () => {
    const second = { ...tour, id: 'second', name: 'Hessen loop 02' } as Tour;
    const text = seriesSubmissionText('Hessen loops', [
      { tour, findings: [] },
      {
        tour: second,
        findings: [{ code: CheckCode.notReviewed, severity: CheckSeverity.problem }],
      },
    ]);
    expect(text).toContain('## Series: Hessen loops (2 tours)');
    expect(text).toContain('| `tours/tour-tour-id.xtour` | none |');
    expect(text).toContain('`tours/hessen-loop-02.xtour` | `not-reviewed` |');
    expect(text).toContain('- [ ] I made these tours');
  });
});
