import { describe, expect, it } from 'vitest';
import { companionPage } from '../companion-page';
import { CompanionKeys } from '../companion.constants';

describe('the companion page', () => {
  it('carries every string as JSON that cannot close its script element', () => {
    const { html, script } = companionPage(
      (key) => (key === 'companion.title' ? 'Tour </script><b>' : key),
      'uk',
    );
    expect(html).toContain('<html lang="uk">');
    expect(html).toContain('<title>Tour &#60;/script&#62;&#60;b&#62;</title>');
    const json = /<script type="application\/json" id="strings">(.*)<\/script>/u.exec(html)?.[1];
    expect(json).not.toContain('</script>');
    const strings = JSON.parse(json ?? '{}') as Record<string, string>;
    expect(Object.keys(strings)).toEqual([...CompanionKeys]);
    expect(strings['companion.title']).toBe('Tour </script><b>');
    expect(script).toContain("fetch('/state'");
    expect(script).not.toContain('innerHTML');
  });
});
