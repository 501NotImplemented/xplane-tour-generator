import { describe, expect, it } from 'vitest';
import { cleanText, TourSchema } from '../tour-schema';
import { sampleTour } from './tour-fixture';

describe('tour schema', () => {
  it('accepts a canonical tour as it is', () => {
    expect(TourSchema.parse(sampleTour())).toEqual(sampleTour());
  });

  it('removes HTML tags and control characters from text', () => {
    expect(cleanText(' <b>Bold</b> <script>x()</script>hop\u0007 ')).toBe('Bold x()hop');
    const parsed = TourSchema.parse({ ...sampleTour(), name: '<img src=x onerror=y>Hop' });
    expect(parsed.name).toBe('Hop');
  });

  it('drops fields it does not know', () => {
    const parsed = TourSchema.parse({ ...sampleTour(), script: 'run me' });
    expect(parsed).not.toHaveProperty('script');
  });

  it('refuses another schema version, a broken route and bad values', () => {
    expect(TourSchema.safeParse({ ...sampleTour(), schemaVersion: 2 }).success).toBe(false);
    const tour = sampleTour();
    const broken = { ...tour, legs: tour.legs.map((leg) => ({ ...leg, to: 'EDDF' })) };
    const result = TourSchema.safeParse(broken);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toContain('does not run from stop 1 to stop 2');
    const stops = tour.stops.map((stop) => ({ ...stop, latitude: 95 }));
    expect(TourSchema.safeParse({ ...tour, stops }).success).toBe(false);
    expect(TourSchema.safeParse({ ...tour, id: '../../etc' }).success).toBe(false);
  });
});
