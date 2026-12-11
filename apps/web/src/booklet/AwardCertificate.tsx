/**
 * A tour award's certificate (plan, Phase 13 slice 2): one landscape page
 * to print or save as a PDF from the print dialog. The pilot's name is
 * typed on the page and kept in this browser only. Local: no body issues
 * it, and the page says so.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { awardEvidence, AwardEvidence, CommonKey, type TourAward } from '@xtour/core';
import { api } from '../api-client';
import { AwardBadge } from '../TourAwards';
import { MaxPilotName, PilotNameKey } from './certificate.constants';
import './certificate.css';

const EvidenceKeys: Readonly<Record<AwardEvidence, CommonKey>> = {
  [AwardEvidence.track]: CommonKey.awardsEvidenceTrack,
  [AwardEvidence.logbook]: CommonKey.awardsEvidenceLogbook,
  [AwardEvidence.mixed]: CommonKey.awardsEvidenceMixed,
};

export function AwardCertificate({ tourId, version }: { tourId: string; version: string }) {
  const { t, i18n } = useTranslation();
  const [award, setAward] = useState<TourAward | null>();
  const [pilot, setPilot] = useState(() => localStorage.getItem(PilotNameKey) ?? '');

  useEffect(() => {
    api.awards().then(
      (awards) =>
        setAward(
          awards.find(
            (entry) => entry.tourId === tourId && (version === '' || entry.tourVersion === version),
          ) ?? null,
        ),
      () => setAward(null),
    );
  }, [tourId, version]);
  useEffect(() => {
    if (award !== undefined && award !== null)
      document.title = t(CommonKey.certificateTitle) + ` – ${award.tourName}`;
  }, [award, t]);

  if (award === undefined) return <p className="certificate-note">…</p>;
  if (award === null) {
    return <p className="certificate-note">{t(CommonKey.certificateMissing)}</p>;
  }
  const day = (value: string) =>
    new Date(value).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  return (
    <div className="certificate-desk">
      <div className="certificate-tools no-print">
        <label>
          <span>{t(CommonKey.certificatePilot)}</span>
          <input
            value={pilot}
            maxLength={MaxPilotName}
            onChange={(event) => {
              setPilot(event.target.value);
              localStorage.setItem(PilotNameKey, event.target.value);
            }}
          />
        </label>
        <button type="button" onClick={() => window.print()}>
          {t(CommonKey.certificatePrint)}
        </button>
        <span className="muted small">{t(CommonKey.certificatePrintHint)}</span>
      </div>
      <article className="certificate">
        <AwardBadge award={award} />
        <p className="certificate-kind">{t(CommonKey.certificateTitle)}</p>
        {pilot.trim() !== '' && (
          <>
            <p className="certificate-pilot">{pilot.trim()}</p>
            <p>{t(CommonKey.certificateFlew)}</p>
          </>
        )}
        <h1 className="certificate-tour">{award.tourName}</h1>
        <p>
          {t(CommonKey.certificateRoute, {
            from: award.from,
            to: award.to,
            count: award.legs,
            nm: award.distanceNm,
          })}
        </p>
        <p>
          {award.startedAt === null || day(award.startedAt) === day(award.completedAt)
            ? t(CommonKey.certificateFinished, { day: day(award.completedAt) })
            : t(CommonKey.certificateDates, {
                from: day(award.startedAt ?? award.completedAt),
                to: day(award.completedAt),
              })}
        </p>
        <p className="certificate-evidence">
          {t(EvidenceKeys[awardEvidence(award)], { ...award.evidence })}
        </p>
        <p className="certificate-footer">
          {t(CommonKey.certificateFooter, { version: award.tourVersion })}
        </p>
      </article>
    </div>
  );
}
