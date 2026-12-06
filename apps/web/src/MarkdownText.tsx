/** A briefing's Markdown (markdown.ts) as React elements: no HTML from the text. */
import { createElement, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type AirportDetail, type BriefingFactField } from '@xtour/core';
import { airportFactText, airportForFact } from './airport-fact';
import { parseMarkdown, type Inline } from './markdown';

/** A fact from the reader's airport database; the bare ident until it is there. */
function AirportFact({ ident, field }: { ident: string; field: BriefingFactField }) {
  const { t } = useTranslation();
  const [airport, setAirport] = useState<AirportDetail | null>();
  useEffect(() => {
    let live = true;
    void airportForFact(ident).then((found) => live && setAirport(found ?? null));
    return () => {
      live = false;
    };
  }, [ident]);
  if (airport === undefined) return <span className="fact">{ident}</span>;
  if (airport === null) {
    return (
      <span className="fact unknown" title={t(CommonKey.briefingFactUnknown, { ident })}>
        {ident}
      </span>
    );
  }
  return <span className="fact">{airportFactText(airport, field, t)}</span>;
}

function inlines(items: readonly Inline[]): ReactNode[] {
  return items.map((inline, index) => {
    switch (inline.kind) {
      case 'text':
        return inline.text;
      case 'code':
        return <code key={index}>{inline.text}</code>;
      case 'fact':
        return <AirportFact key={index} ident={inline.ident} field={inline.field} />;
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
