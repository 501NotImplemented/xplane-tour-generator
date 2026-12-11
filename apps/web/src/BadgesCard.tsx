/**
 * The pilot's badges (plan, awards slice 3): a page of the Logbook, by
 * family, each badge drawn as a medal (the family gives the shape, the
 * level the colour) with its level, progress and when it was earned.
 * Hidden badges show only once found; the rest are counted.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  CloudSun,
  Flag,
  Globe,
  Plane,
  MapPin,
  PlaneLanding,
  Siren,
  Sparkles,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import {
  BadgeEvidence,
  BadgeFamily,
  CommonKey,
  type BadgeState,
  type BadgesResponse,
} from '@xtour/core';
import { api } from './api-client';
import { BadgeIcons } from './badge-icons';
import {
  DotColours,
  FamilyCorners,
  IconColour,
  LockedColours,
  Medal,
  TierColours,
} from './badge-medal.constants';

const FamilyIcons: Readonly<Record<BadgeFamily, LucideIcon>> = {
  [BadgeFamily.airports]: MapPin,
  [BadgeFamily.landings]: PlaneLanding,
  [BadgeFamily.aircraft]: Plane,
  [BadgeFamily.geography]: Globe,
  [BadgeFamily.conditions]: CloudSun,
  [BadgeFamily.emergencies]: Siren,
  [BadgeFamily.endurance]: Timer,
  [BadgeFamily.tours]: Flag,
  [BadgeFamily.seasonal]: CalendarDays,
  [BadgeFamily.hidden]: Sparkles,
};

/** The outline of a regular shape with `corners` corners, a point at the top. */
function outline(corners: number, radius: number): string {
  const points: string[] = [];
  for (let index = 0; index < corners; index += 1) {
    const angle = (index * Medal.fullTurn) / corners - Medal.quarterTurn;
    points.push(
      `${(Medal.centre + radius * Math.cos(angle)).toFixed(Medal.coordinateDecimals)},${(Medal.centre + radius * Math.sin(angle)).toFixed(Medal.coordinateDecimals)}`,
    );
  }
  return points.join(' ');
}

function Shape({
  corners,
  radius,
  ...paint
}: {
  corners: number;
  radius: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  return corners === 0 ? (
    <circle cx={Medal.centre} cy={Medal.centre} r={radius} {...paint} />
  ) : (
    <polygon points={outline(corners, radius)} {...paint} />
  );
}

/** The medal: the family's shape and icon, the tier's colours, a dot per level. */
export function BadgeMedal({ badge, label }: { badge: BadgeState; label: string }) {
  const colours = badge.tier === null ? LockedColours : TierColours[badge.tier];
  const corners = FamilyCorners[badge.family];
  const Icon = BadgeIcons[badge.id] ?? FamilyIcons[badge.family];
  const dots = badge.levels > 1 ? badge.levels : 0;
  const firstDot = Medal.centre - (dots - 1) * Medal.dotSpacing * Medal.half;
  const iconAt = Medal.centre - Medal.iconSize * Medal.half;
  return (
    <svg
      className={badge.level === 0 ? 'badge-medal locked' : 'badge-medal'}
      viewBox={`0 0 ${Medal.size} ${Medal.size}`}
      width={Medal.size}
      height={Medal.size}
      role="img"
      aria-label={label}
    >
      <Shape corners={corners} radius={Medal.radius} fill={colours.rim} />
      <Shape corners={corners} radius={Medal.innerRadius} fill={colours.face} />
      <Icon
        x={iconAt}
        y={iconAt - Medal.iconRaise}
        width={Medal.iconSize}
        height={Medal.iconSize}
        color={IconColour}
        aria-hidden
      />
      {Array.from({ length: dots }, (_, index) => (
        <circle
          key={index}
          cx={firstDot + index * Medal.dotSpacing}
          cy={Medal.dotY}
          r={Medal.dotRadius}
          fill={index < badge.level ? DotColours.earned : DotColours.open}
        />
      ))}
    </svg>
  );
}

function BadgeTile({ badge }: { badge: BadgeState }) {
  const { t, i18n } = useTranslation();
  const name = t(`badges.${badge.id}.name`);
  const number = (value: number) => value.toLocaleString(i18n.language);
  const last = badge.earned.at(-1);
  const level =
    badge.level === 0
      ? t(CommonKey.badgesLocked)
      : badge.levels > 1
        ? t(CommonKey.badgesLevel, { level: badge.level, levels: badge.levels })
        : '';
  return (
    <li className={badge.level === 0 ? 'badge-tile locked' : 'badge-tile'}>
      <BadgeMedal badge={badge} label={`${name}. ${level}`} />
      <div className="badge-text">
        <span className="badge-name">{name}</span>
        <span className="small">{t(`badges.${badge.id}.text`)}</span>
        {level !== '' && <span className="muted small">{level}</span>}
        {badge.next !== null && badge.levels > 1 && badge.value > 0 && (
          <>
            <progress value={Math.min(badge.value, badge.next)} max={badge.next} />
            <span className="muted small">
              {t(CommonKey.badgesProgress, {
                value: number(badge.value),
                next: number(badge.next),
              })}
            </span>
          </>
        )}
        {last !== undefined && (
          <span className="muted small">
            {t(CommonKey.badgesEarnedOn, {
              day: new Date(last.at).toLocaleDateString(i18n.language, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }),
            })}
            {last.evidence === BadgeEvidence.logbook && ` · ${t(CommonKey.badgesFromLogbook)}`}
          </span>
        )}
        {badge.certificate && badge.level > 0 && (
          <a
            href={api.badgeCertificateUrl(badge.id, i18n.language)}
            target="_blank"
            rel="noreferrer"
            className="small"
          >
            {t(CommonKey.awardsCertificate)}
          </a>
        )}
      </div>
    </li>
  );
}

export function BadgesCard({ lastFlightId }: { lastFlightId: string | undefined }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<BadgesResponse>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.badges().then(setResult, () => setFailed(true));
  }, [lastFlightId]);

  if (result === undefined) {
    return failed ? <p className="error">{t(CommonKey.badgesFailed)}</p> : null;
  }
  const earned = result.badges.filter((badge) => badge.level > 0).length;
  const total = result.badges.length + result.hiddenLeft;
  return (
    <section className="card badges">
      <h2>{t(CommonKey.logbookBadges)}</h2>
      <p className="muted small">{t(CommonKey.badgesIntro)}</p>
      <p>{earned === 0 ? t(CommonKey.badgesNone) : t(CommonKey.badgesEarned, { earned, total })}</p>
      {Object.values(BadgeFamily).map((family) => {
        // Earned first; otherwise in the catalog's order.
        const badges = result.badges
          .filter((badge) => badge.family === family)
          .sort((a, b) => Number(b.level > 0) - Number(a.level > 0));
        if (badges.length === 0 && family !== BadgeFamily.hidden) return null;
        return (
          <section key={family} className="badge-family">
            <h3>{t(`badgesPage.family.${family}`)}</h3>
            {family === BadgeFamily.emergencies && (
              <p className="muted small">{t(CommonKey.badgesNote)}</p>
            )}
            {badges.length > 0 && (
              <ul className="badge-grid">
                {badges.map((badge) => (
                  <BadgeTile key={badge.id} badge={badge} />
                ))}
              </ul>
            )}
            {family === BadgeFamily.hidden && result.hiddenLeft > 0 && (
              <p className="muted small">
                {t(CommonKey.badgesHiddenLeft, { count: result.hiddenLeft })}
              </p>
            )}
          </section>
        );
      })}
    </section>
  );
}
