/**
 * Tour awards (plan, Phase 13 slice 1): a badge the app draws for each
 * version of a tour flown to the end, with how its legs were shown
 * flown. In the Statistics section, and on a finished tour's page.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  awardEvidence,
  awardOf,
  AwardEvidence,
  CommonKey,
  type Tour,
  type TourAward,
} from '@xtour/core';
import { api } from './api-client';
import { badgeHue } from './airline-view';
import { Badge } from './award-badge.constants';

const EvidenceKeys: Readonly<Record<AwardEvidence, CommonKey>> = {
  [AwardEvidence.track]: CommonKey.awardsEvidenceTrack,
  [AwardEvidence.logbook]: CommonKey.awardsEvidenceLogbook,
  [AwardEvidence.mixed]: CommonKey.awardsEvidenceMixed,
};

/** Stars on the ribbon: by how the legs were shown flown. */
const EvidenceStars: Readonly<Record<AwardEvidence, number>> = {
  [AwardEvidence.track]: 3,
  [AwardEvidence.logbook]: 2,
  [AwardEvidence.mixed]: 1,
};

function star(cx: number, cy: number): string {
  const corners: string[] = [];
  for (let index = 0; index < Badge.starCorners; index += 1) {
    const radius =
      index % Badge.cornersPerPoint === 0 ? Badge.starRadius : Badge.starRadius * Badge.starInner;
    const angle = (index * Badge.fullTurn) / Badge.starCorners - Badge.quarterTurn;
    corners.push(
      `${(cx + radius * Math.cos(angle)).toFixed(Badge.coordinateDecimals)},${(cy + radius * Math.sin(angle)).toFixed(Badge.coordinateDecimals)}`,
    );
  }
  return corners.join(' ');
}

/** The badge: a medal in the tour's own colour, its first and last airport, stars by evidence. */
export function AwardBadge({ award }: { award: TourAward }) {
  const hue = badgeHue(award.tourId);
  const stars = EvidenceStars[awardEvidence(award)];
  const first = Badge.centre - (stars - 1) * Badge.starSpacing * Badge.half;
  return (
    <svg
      className="award-badge"
      viewBox={`0 0 ${Badge.size} ${Badge.size}`}
      width={Badge.size}
      height={Badge.size}
      role="img"
      aria-label={award.tourName}
    >
      <circle
        cx={Badge.centre}
        cy={Badge.centre}
        r={Badge.outerRadius}
        fill={`hsl(${hue} 55% 42%)`}
      />
      <circle
        cx={Badge.centre}
        cy={Badge.centre}
        r={Badge.innerRadius}
        fill="none"
        stroke="hsl(45 90% 75%)"
        strokeWidth="2"
        strokeDasharray="3 2"
      />
      <text x={Badge.centre} y={Badge.firstLineY} textAnchor="middle" className="award-badge-ident">
        {award.from}
      </text>
      <text
        x={Badge.centre}
        y={Badge.secondLineY}
        textAnchor="middle"
        className="award-badge-ident"
      >
        {award.to === award.from ? '↺' : award.to}
      </text>
      {Array.from({ length: stars }, (_, index) => (
        <polygon
          key={index}
          points={star(first + index * Badge.starSpacing, Badge.starY)}
          fill="hsl(45 95% 60%)"
        />
      ))}
    </svg>
  );
}

function AwardFacts({ award, named = true }: { award: TourAward; named?: boolean }) {
  const { t, i18n } = useTranslation();
  const certificate = (
    <a
      href={api.certificateUrl(award.tourId, award.tourVersion, i18n.language)}
      target="_blank"
      rel="noreferrer"
      className="small"
    >
      {t(CommonKey.awardsCertificate)}
    </a>
  );
  const day = new Date(award.completedAt).toLocaleDateString(i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return (
    <>
      {named && <span className="award-name">{award.tourName}</span>}
      <span className="muted small">
        {t(CommonKey.awardsFacts, {
          version: award.tourVersion,
          day,
          count: award.legs,
          nm: award.distanceNm,
        })}
      </span>
      <span className="small">{t(EvidenceKeys[awardEvidence(award)], { ...award.evidence })}</span>
      {certificate}
    </>
  );
}

/** A finished tour's award on its page. */
export function TourAwardLine({ tour }: { tour: Tour }) {
  const { t } = useTranslation();
  const award = awardOf(tour);
  if (award === undefined) return null;
  return (
    <div className="award-line" role="note">
      <AwardBadge award={award} />
      <div className="award-text">
        <strong>{t(CommonKey.awardsEarned)}</strong>
        <AwardFacts award={award} named={false} />
      </div>
    </div>
  );
}

/** The awards in the Statistics section; nothing until the first is earned. */
export function AwardList({ refresh }: { refresh: unknown }) {
  const { t } = useTranslation();
  const [awards, setAwards] = useState<readonly TourAward[]>([]);
  useEffect(() => {
    api.awards().then(setAwards, () => setAwards([]));
  }, [refresh]);
  if (awards.length === 0) return null;
  return (
    <>
      <h3>{t(CommonKey.awardsTitle, { count: awards.length })}</h3>
      <p className="muted small">{t(CommonKey.awardsIntro)}</p>
      <ol className="award-list">
        {awards.map((award) => (
          <li key={`${award.tourId}-${award.tourVersion}`}>
            <AwardBadge award={award} />
            <div className="award-text">
              <AwardFacts award={award} />
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
