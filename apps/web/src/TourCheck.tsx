/**
 * The check before publishing (plan, section 13), folded beside the
 * export: what would trip up another pilot who downloads the tour.
 * Asked again whenever the tour changes while it is open.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  catalogPackagePath,
  CheckCode,
  CheckSeverity,
  CommonKey,
  submissionText,
  testFlightResults,
  type CheckFinding,
  type Tour,
} from '@xtour/core';
import { api } from './api-client';
import { legResultText } from './flight-view';
import { countryName } from './rule-text';

const CodeKeys: Readonly<Record<CheckCode, CommonKey>> = {
  [CheckCode.unknownAirport]: CommonKey.checkUnknownAirport,
  [CheckCode.notReviewed]: CommonKey.checkNotReviewed,
  [CheckCode.legTooLong]: CommonKey.checkLegTooLong,
  [CheckCode.legTooShort]: CommonKey.checkLegTooShort,
  [CheckCode.noAlternates]: CommonKey.checkNoAlternates,
  [CheckCode.departsInDark]: CommonKey.checkDepartsInDark,
  [CheckCode.arrivesInDark]: CommonKey.checkArrivesInDark,
  [CheckCode.legsOverlap]: CommonKey.checkLegsOverlap,
  [CheckCode.outsideDepartureWindow]: CommonKey.checkOutsideDepartureWindow,
  [CheckCode.timeLimitTooShort]: CommonKey.checkTimeLimitTooShort,
  [CheckCode.altitudeBandInverted]: CommonKey.checkAltitudeBandInverted,
  [CheckCode.waypointOffCourse]: CommonKey.checkWaypointOffCourse,
  [CheckCode.validityInverted]: CommonKey.checkValidityInverted,
  [CheckCode.validityEnded]: CommonKey.checkValidityEnded,
  [CheckCode.plannedOutsideValidity]: CommonKey.checkPlannedOutsideValidity,
  [CheckCode.noAuthor]: CommonKey.checkNoAuthor,
  [CheckCode.noBriefing]: CommonKey.checkNoBriefing,
  [CheckCode.missingTranslation]: CommonKey.checkMissingTranslation,
  [CheckCode.customsMissing]: CommonKey.checkCustomsMissing,
  [CheckCode.customsNotCovered]: CommonKey.checkCustomsNotCovered,
};

/** A language code by its name in the UI language: "uk" → "українська". */
function languageName(code: string, uiLanguage: string): string {
  try {
    return new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "Leg 2: no alternates." */
export function findingText(finding: CheckFinding, t: TFunction, uiLanguage: string): string {
  const values = { ...finding.values };
  if (typeof values.language === 'string')
    values.language = languageName(values.language, uiLanguage);
  if (typeof values.country === 'string') values.country = countryName(values.country, uiLanguage);
  const text = t(CodeKeys[finding.code], values);
  // The texts start in lower case, to follow "Leg 2:"; alone, they start a sentence.
  return finding.leg === undefined
    ? text.charAt(0).toLocaleUpperCase(uiLanguage) + text.slice(1)
    : `${t(CommonKey.checkLeg, { number: finding.leg + 1 })}: ${text}`;
}

type Checked = readonly CheckFinding[] | 'loading' | 'failed';

export function TourCheck({ tourId, updatedAt }: { tourId: string; updatedAt: string }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<Checked>('loading');

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setChecked('loading');
    api.checkTour(tourId).then(
      (findings) => live && setChecked(findings),
      () => live && setChecked('failed'),
    );
    return () => {
      live = false;
    };
  }, [open, tourId, updatedAt]);

  const group = (severity: CheckSeverity, heading: CommonKey) => {
    if (typeof checked === 'string') return null;
    const found = checked.filter((finding) => finding.severity === severity);
    if (found.length === 0) return null;
    return (
      <>
        <p className={severity === CheckSeverity.problem ? 'check-heading error' : 'check-heading'}>
          {t(heading)}
        </p>
        <ul className="check-findings">
          {found.map((finding, index) => (
            <li key={index}>{findingText(finding, t, i18n.language)}</li>
          ))}
        </ul>
      </>
    );
  };

  return (
    <details
      className="tour-check"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>{t(CommonKey.checkTitle)}</summary>
      {checked === 'loading' ? (
        <p className="muted">{t(CommonKey.checkRunning)}</p>
      ) : checked === 'failed' ? (
        <p className="error">{t(CommonKey.checkFailed)}</p>
      ) : checked.length === 0 ? (
        <p>{t(CommonKey.checkNone)}</p>
      ) : (
        <>
          {group(CheckSeverity.problem, CommonKey.checkProblems)}
          {group(CheckSeverity.note, CommonKey.checkNotes)}
          <p className="muted small">{t(CommonKey.checkHint)}</p>
        </>
      )}
    </details>
  );
}

/**
 * The author's test flights (plan, section 13): each leg's last result,
 * apart from the tour's progress. Shown once there is one.
 */
export function TestFlightResults({
  tour,
  busy,
  onClear,
}: {
  tour: Tour;
  busy: boolean;
  onClear: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const results = testFlightResults(tour);
  if (results.length === 0) return null;
  return (
    <section className="test-flight">
      <p className="check-heading">{t(CommonKey.testFlyResults)}</p>
      <ul className="check-findings">
        {results.map((entry) => (
          <li key={entry.index}>
            {t(CommonKey.checkLeg, { number: entry.index + 1 })} ({entry.from}–{entry.to}):{' '}
            <span className={`leg-result ${entry.outcome}`}>{legResultText(entry, t)}</span>
          </li>
        ))}
      </ul>
      <p className="muted small">{t(CommonKey.testFlyResultsHint)}</p>
      <button type="button" disabled={busy} onClick={() => void onClear()}>
        {t(CommonKey.testFlyClear)}
      </button>
    </section>
  );
}

/**
 * Submitting the tour to a catalog (Phase 4): the package to save, where
 * it goes in the catalog repository, and the pull request description,
 * made from the tour and its check.
 */
export function PublishPanel({ tour }: { tour: Tour }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [findings, setFindings] = useState<readonly CheckFinding[] | undefined>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setCopied(false);
    api.checkTour(tour.id).then(
      (found) => live && setFindings(found),
      () => live && setFindings([]),
    );
    return () => {
      live = false;
    };
  }, [open, tour.id, tour.updatedAt]);

  const text = findings === undefined ? '' : submissionText(tour, findings);
  const problems = (findings ?? []).some((finding) => finding.severity === CheckSeverity.problem);
  return (
    <details
      className="tour-check publish"
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>{t(CommonKey.publishTitle)}</summary>
      <p className="muted">{t(CommonKey.publishIntro)}</p>
      {problems && <p className="error">{t(CommonKey.publishProblems)}</p>}
      <p>
        {t(CommonKey.publishPath, { path: catalogPackagePath(tour) })}{' '}
        <a className="button" href={api.packageUrl(tour.id)} download>
          {t(CommonKey.publishSave)}
        </a>
      </p>
      {findings === undefined ? (
        <p className="muted">{t(CommonKey.checkRunning)}</p>
      ) : (
        <>
          <textarea
            className="publish-description"
            readOnly
            value={text}
            aria-label={t(CommonKey.publishTitle)}
          />
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
          >
            {t(CommonKey.publishCopy)}
          </button>{' '}
          {copied && <span className="success">{t(CommonKey.publishCopied)}</span>}
        </>
      )}
    </details>
  );
}
