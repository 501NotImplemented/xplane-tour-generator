/** A briefing's Markdown (markdown.ts) as React elements: no HTML from the text. */
import { createElement, type ReactNode } from 'react';
import { parseMarkdown, type Inline } from './markdown';

function inlines(items: readonly Inline[]): ReactNode[] {
  return items.map((inline, index) => {
    switch (inline.kind) {
      case 'text':
        return inline.text;
      case 'code':
        return <code key={index}>{inline.text}</code>;
      case 'strong':
        return <strong key={index}>{inlines(inline.children)}</strong>;
      case 'em':
        return <em key={index}>{inlines(inline.children)}</em>;
      case 'link':
        return (
          <a key={index} href={inline.href} target="_blank" rel="noreferrer">
            {inlines(inline.children)}
          </a>
        );
    }
  });
}

/** Lowest heading level of the page (h4 in the tour view): # maps to it. */
const DefaultHeadingBase = 4;
const DeepestHeading = 6;

export function Markdown({
  text,
  headingBase = DefaultHeadingBase,
  className = 'markdown',
}: {
  text: string;
  headingBase?: number;
  className?: string;
}) {
  const blocks = parseMarkdown(text);
  if (blocks.length === 0) return null;
  return (
    <div className={className}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'heading':
            return createElement(
              `h${Math.min(headingBase + block.level - 1, DeepestHeading)}`,
              { key: index },
              inlines(block.inlines),
            );
          case 'paragraph':
            return <p key={index}>{inlines(block.inlines)}</p>;
          case 'quote':
            return <blockquote key={index}>{inlines(block.inlines)}</blockquote>;
          case 'list': {
            const items = block.items.map((item, at) => <li key={at}>{inlines(item)}</li>);
            return block.ordered ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
          }
        }
      })}
    </div>
  );
}
