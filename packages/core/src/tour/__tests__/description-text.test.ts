import { describe, expect, it } from 'vitest';
import { shownDescription } from '../description-text';

describe('shownDescription', () => {
  it("cuts the download site's own parts after the author's text", () => {
    const page = [
      'A route through the Alps.',
      '',
      'Updates',
      'Release 1.3b adjusts the weather',
      'Other Downloads',
      'Floyds Epic Clouds',
      'Interaction activity',
      '30 days',
      'Creator responds to 100% of comments',
    ].join('\n');
    expect(shownDescription(page)).toBe(
      'A route through the Alps.\n\nUpdates\nRelease 1.3b adjusts the weather',
    );
  });

  it('leaves a description without them as it is', () => {
    expect(shownDescription('Fly the coast.\nRequired: a floatplane.')).toBe(
      'Fly the coast.\nRequired: a floatplane.',
    );
  });
});
