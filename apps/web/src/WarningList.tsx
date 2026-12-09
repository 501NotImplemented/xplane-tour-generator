/**
 * A tour's or candidate's warnings, the same warning of several legs said
 * once. Problems (a closed airport, a runway the class cannot use, a
 * border without customs) are red and come first; notes (leg lengths,
 * alternates, daylight) are quieter. In an open tour the list folds into
 * one line unless there is a problem.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type RouteWarning } from '@xtour/core';
import { warningLines } from './generator-form';

export function WarningList({
  warnings,
  folded = false,
}: {
  warnings: readonly RouteWarning[];
  /** One line to open (the open tour); otherwise the list itself. */
  folded?: boolean;
}) {
  const { t } = useTranslation();
  if (warnings.length === 0) return null;
  const lines = warningLines(warnings, t);
  const problems = lines.some((line) => line.problem);
  const list = (
    <ul className="warnings">
      {lines.map((line) => (
        <li key={line.key} className={line.problem ? 'error' : 'warning-note'}>
          {line.text}
        </li>
      ))}
    </ul>
  );
  if (!folded) return list;
  return (
    <details className={problems ? 'tour-warnings has-problems' : 'tour-warnings'} open={problems}>
      <summary>
        <span aria-hidden="true">⚠ </span>
        {t(CommonKey.toursWarningsSummary, { count: lines.length })}
      </summary>
      {!problems && <p className="muted">{t(CommonKey.toursWarningsNotesOnly)}</p>}
      {list}
    </details>
  );
}
