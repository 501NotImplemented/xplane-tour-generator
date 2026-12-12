import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

/** The declarations of the first rule whose selector list is exactly this. */
function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`no rule ${selector}`);
  return css.slice(at, css.indexOf('}', at));
}

describe('styles', () => {
  // Reported: the map popup was light text on white in the night theme, as
  // maplibre-gl.css, loaded with the map after styles.css, set its background.
  it("gives the map popup the theme's colours, more specific than maplibre-gl.css", () => {
    const popup = rule('.maplibregl-map .maplibregl-popup-content');
    expect(popup).toContain('background: var(--surface)');
    expect(popup).toContain('color: var(--ink)');
    expect(css).toMatch(
      /\.maplibregl-map \.maplibregl-popup-anchor-bottom \.maplibregl-popup-tip[^{]*\{\s*border-top-color: var\(--surface\)/u,
    );
  });

  // Reported: the country filter's dropdown was Chrome's white datalist.
  it("draws the country list in the theme's colours", () => {
    const list = rule('.combo-list');
    expect(list).toContain('background: var(--surface)');
    expect(list).toContain('color: var(--ink)');
  });

  it('colours the source marks from the theme, readable by day and by night', () => {
    for (const source of ['current', 'historic', 'schedules', 'board']) {
      expect(rule(`.source-tag.source-${source}`)).toMatch(/color: var\(--[a-z-]+\)/u);
    }
  });
});

describe('grand tour form', () => {
  // Reported: the checkboxes stood off the fields' left edge, one with no gap to its text.
  it('puts each checkbox on a row of its own, on the left edge, one gap to its text', () => {
    const check = rule('.grand-form > label.check');
    expect(check).toContain('flex-basis: 100%');
    expect(check).toContain('gap: 8px');
    expect(rule(".grand-form > label.check > input[type='checkbox']")).toContain('margin: 0');
  });
});
