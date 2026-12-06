/**
 * A small Markdown subset for briefings: headings (#, ##, ###),
 * paragraphs, bullet and numbered lists, quotes, **bold**, *italic*,
 * `code`, [links](https://…) and airport facts ({{UKLL runways}},
 * briefing-facts.ts in the core, filled in from the airport database when
 * shown). Parsed into a model the page renders as
 * React elements, so author text never becomes HTML; links go only to
 * http, https and mailto addresses.
 */

import { BriefingFactSource, briefingFact, type BriefingFactField } from '@xtour/core';

export type Inline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'fact'; readonly ident: string; readonly field: BriefingFactField }
  | { readonly kind: 'strong'; readonly children: readonly Inline[] }
  | { readonly kind: 'em'; readonly children: readonly Inline[] }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'link'; readonly href: string; readonly children: readonly Inline[] };

export type Block =
  | { readonly kind: 'heading'; readonly level: number; readonly inlines: readonly Inline[] }
  | { readonly kind: 'paragraph'; readonly inlines: readonly Inline[] }
  | { readonly kind: 'quote'; readonly inlines: readonly Inline[] }
  | {
      readonly kind: 'list';
      readonly ordered: boolean;
      readonly items: readonly (readonly Inline[])[];
    };

const Heading = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const Bullet = /^\s*[-*+]\s+(.*)$/;
const Numbered = /^\s*\d{1,3}[.)]\s+(.*)$/;
const Quote = /^\s*>\s?(.*)$/;
const SafeHref = /^(https?:\/\/|mailto:)[^\s<>"]+$/i;

// One inline token: bold, italic (* or _), code, a link, or an airport fact.
const MarkToken =
  /(\*\*(?=\S)([^*]*?\S)\*\*)|(\*(?=\S)([^*]*?\S)\*)|(\b_(?=\S)([^_]*?\S)_\b)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))/;
const Token = new RegExp(`${MarkToken.source}|(${BriefingFactSource})`);

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let rest = text;
  while (rest !== '') {
    const match = Token.exec(rest);
    if (match === null) {
      out.push({ kind: 'text', text: rest });
      break;
    }
    if (match.index > 0) out.push({ kind: 'text', text: rest.slice(0, match.index) });
    const [whole, , bold, , italic, , underscored, , code, , label, href, fact, ident, field] =
      match;
    if (bold !== undefined) out.push({ kind: 'strong', children: parseInline(bold) });
    else if (italic !== undefined) out.push({ kind: 'em', children: parseInline(italic) });
    else if (underscored !== undefined)
      out.push({ kind: 'em', children: parseInline(underscored) });
    else if (code !== undefined) out.push({ kind: 'code', text: code });
    else if (fact !== undefined && ident !== undefined)
      out.push({ kind: 'fact', ...briefingFact(ident, field) });
    else if (label !== undefined && href !== undefined) {
      out.push(
        SafeHref.test(href)
          ? { kind: 'link', href, children: parseInline(label) }
          : { kind: 'text', text: label },
      );
    }
    rest = rest.slice(match.index + whole.length);
  }
  return out;
}

const joined = (lines: readonly string[]): string =>
  lines
    .map((line) => line.trim())
    .join(' ')
    .trim();

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let quote: string[] = [];
  let list: { ordered: boolean; items: string[][] } | undefined;

  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: 'paragraph', inlines: parseInline(joined(paragraph)) });
    }
    if (quote.length > 0) blocks.push({ kind: 'quote', inlines: parseInline(joined(quote)) });
    if (list !== undefined) {
      blocks.push({
        kind: 'list',
        ordered: list.ordered,
        items: list.items.map((item) => parseInline(joined(item))),
      });
    }
    paragraph = [];
    quote = [];
    list = undefined;
  };

  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (line.trim() === '') {
      flush();
      continue;
    }
    const heading = Heading.exec(line);
    if (heading !== null) {
      flush();
      const level = (heading[1] ?? '#').length;
      blocks.push({ kind: 'heading', level, inlines: parseInline(heading[2] ?? '') });
      continue;
    }
    const bullet = Bullet.exec(line);
    const numbered = bullet === null ? Numbered.exec(line) : null;
    const item = bullet ?? numbered;
    if (item !== null) {
      const ordered = numbered !== null;
      if (list === undefined || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push([item[1] ?? '']);
      continue;
    }
    const quoted = Quote.exec(line);
    if (quoted !== null && list === undefined && paragraph.length === 0) {
      quote.push(quoted[1] ?? '');
      continue;
    }
    // A plain line goes on with the open list item, quote or paragraph.
    if (list !== undefined) list.items.at(-1)?.push(line);
    else if (quote.length > 0) quote.push(line);
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

/** The text without its marks, for a title or a search. */
export function plainText(inlines: readonly Inline[]): string {
  return inlines
    .map((inline) =>
      inline.kind === 'text' || inline.kind === 'code'
        ? inline.text
        : inline.kind === 'fact'
          ? inline.ident
          : plainText(inline.children),
    )
    .join('');
}
