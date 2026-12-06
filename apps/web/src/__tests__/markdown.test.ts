import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, plainText } from '../markdown';

describe('markdown', () => {
  it('reads headings, paragraphs, lists and quotes', () => {
    const blocks = parseMarkdown(
      [
        '# Around Frankfurt',
        'A short loop',
        'over the Taunus.',
        '',
        '- fuel at EDFE',
        '  and check NOTAMs',
        '* camera ready',
        '1. Taunus',
        '2) Rhine',
        '',
        '> Not for real-world navigation.',
        '### Notes ###',
      ].join('\r\n'),
    );
    expect(blocks.map((block) => block.kind)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'heading',
    ]);
    expect(blocks[1]).toEqual({
      kind: 'paragraph',
      inlines: [{ kind: 'text', text: 'A short loop over the Taunus.' }],
    });
    expect(blocks[2]).toMatchObject({ ordered: false, items: { length: 2 } });
    expect(plainText(blocks[2]?.kind === 'list' ? (blocks[2].items[0] ?? []) : [])).toBe(
      'fuel at EDFE and check NOTAMs',
    );
    expect(blocks[3]).toMatchObject({ ordered: true, items: { length: 2 } });
    expect(blocks[5]).toMatchObject({ kind: 'heading', level: 3 });
  });

  it('reads emphasis, code and safe links only', () => {
    expect(
      parseInline('**Bold** and *it* and _it_ in snake_case, `QNH`, [AIP](https://aip.dfs.de/)'),
    ).toEqual([
      { kind: 'strong', children: [{ kind: 'text', text: 'Bold' }] },
      { kind: 'text', text: ' and ' },
      { kind: 'em', children: [{ kind: 'text', text: 'it' }] },
      { kind: 'text', text: ' and ' },
      { kind: 'em', children: [{ kind: 'text', text: 'it' }] },
      { kind: 'text', text: ' in snake_case, ' },
      { kind: 'code', text: 'QNH' },
      { kind: 'text', text: ', ' },
      { kind: 'link', href: 'https://aip.dfs.de/', children: [{ kind: 'text', text: 'AIP' }] },
    ]);
    expect(parseInline('[run](javascript:alert(1))')).toEqual([
      { kind: 'text', text: 'run' },
      { kind: 'text', text: ')' },
    ]);
  });

  it('reads airport facts, and leaves them alone inside code', () => {
    expect(
      parseInline('Runways {{ukll runways}}, call {{UKLL}}; `{{UKLL}}` {{UKLL wind}}'),
    ).toEqual([
      { kind: 'text', text: 'Runways ' },
      { kind: 'fact', ident: 'UKLL', field: 'runways' },
      { kind: 'text', text: ', call ' },
      { kind: 'fact', ident: 'UKLL', field: 'name' },
      { kind: 'text', text: '; ' },
      { kind: 'code', text: '{{UKLL}}' },
      { kind: 'text', text: ' {{UKLL wind}}' },
    ]);
    expect(plainText(parseInline('At {{UKLL elevation}}'))).toBe('At UKLL');
  });

  it('gives nothing for blank text and keeps a lone star', () => {
    expect(parseMarkdown('  \n\n ')).toEqual([]);
    expect(parseInline('5 * 3')).toEqual([{ kind: 'text', text: '5 * 3' }]);
  });
});
