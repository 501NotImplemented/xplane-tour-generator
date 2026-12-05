/** Rules in plain language (rule-text.ts) as a list, with an optional heading. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { RuleLine } from './rule-text';

export function RuleList({ lines, heading }: { lines: readonly RuleLine[]; heading?: ReactNode }) {
  const { t } = useTranslation();
  if (lines.length === 0) return null;
  return (
    <>
      {heading}
      <ul className="rule-list">
        {lines.map((line) => (
          <li key={line.key}>{t(line.key, { ...line.values })}</li>
        ))}
      </ul>
    </>
  );
}
