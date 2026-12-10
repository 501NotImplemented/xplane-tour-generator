/**
 * A badge's certificate (plan, awards slice 3, part 3): Seven Continents,
 * Homeland, Line Crosser and To the Moon and Back give one. The same
 * landscape page as a tour's certificate: the pilot's name typed on the page
 * and kept in this browser only; local, issued by no body.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type BadgeState } from '@xtour/core';
import { api } from '../api-client';
import { BadgeMedal } from '../BadgesCard';
import { PilotNameKey, MaxPilotName } from './certificate.constants';
import './certificate.css';

export function BadgeCertificate({ badgeId }: { badgeId: string }) {
  const { t, i18n } = useTranslation();
  const [badge, setBadge] = useState<BadgeState | null>();
  const [pilot, setPilot] = useState(() => localStorage.getItem(PilotNameKey) ?? '');

  useEffect(() => {
    api.badges().then(
      (result) =>
        setBadge(
          result.badges.find(
            (entry) => entry.id === badgeId && entry.certificate && entry.level > 0,
          ) ?? null,
        ),
      () => setBadge(null),
    );
  }, [badgeId]);
  const name = t(`badges.${badgeId}.name`);
  useEffect(() => {
    if (badge !== undefined && badge !== null)
      document.title = `${t(CommonKey.certificateBadgeTitle)} – ${name}`;
  }, [badge, name, t]);

  if (badge === undefined) return <p className="certificate-note">…</p>;
  const first = badge?.earned[0];
  if (badge === null || first === undefined) {
    return <p className="certificate-note">{t(CommonKey.certificateBadgeMissing)}</p>;
  }
  const day = new Date(first.at).toLocaleDateString(i18n.language, {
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
        <BadgeMedal badge={badge} label={name} />
        <p className="certificate-kind">{t(CommonKey.certificateBadgeTitle)}</p>
        {pilot.trim() !== '' && (
          <>
            <p className="certificate-pilot">{pilot.trim()}</p>
            <p>{t(CommonKey.certificateBadgeEarned)}</p>
          </>
        )}
        <h1 className="certificate-tour">{name}</h1>
        <p>{t(`badges.${badgeId}.text`)}</p>
        <p className="certificate-footer">{t(CommonKey.certificateBadgeFooter, { day })}</p>
      </article>
    </div>
  );
}
