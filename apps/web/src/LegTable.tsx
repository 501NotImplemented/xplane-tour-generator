/**
 * The legs of a route as a compact table (as IVAO's leg lists show them):
 * number, from, to, distance, magnetic course, time and suggested VFR
 * altitude. A row opens to the leg's details: times, true course, alternates,
 * a SimBrief link, what the caller adds (results, actions) and what the sources
 * tell about the airports (LegBriefing).
 */
import { Fragment, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, timetableFlightSummary, type RouteLeg, type TourLeg } from '@xtour/core';
import { LegBriefing } from './LegBriefing';
import { LegSights, type SightWaypointAction } from './LegSights';
import { highestGroundFeet, useLegGround } from './use-leg-ground';
import { compactDuration, legAltitude, simBriefUrl, type LegAirport } from './leg-view';
import { alternatesText, formatCourse, formatDuration, formatUtc } from './route-description';

const Columns = 8;

export function LegTable<Leg extends RouteLeg>({
  legs,
  airports,
  visualRules,
  rowClass,
  details,
  spokes,
  notes,
  sightWaypoint,
  saved = false,
}: {
  legs: readonly Leg[];
  airports: readonly LegAirport[];
  /** VFR aircraft class: altitudes are suggested. */
  visualRules: boolean;
  /** Extra class of a row: "flown", "failed"… */
  rowClass?: (index: number) => string | undefined;
  /** What the opened row shows after the times and alternates. */
  details?: (leg: Leg, index: number) => ReactNode;
  /** Hub and spoke: the spoke of each leg; a heading row starts each spoke. */
  spokes?: readonly number[];
  /** Warnings of each leg, marked by its number. */
  notes?: ReadonlyMap<number, readonly { readonly text: string; readonly problem: boolean }[]>;
  /** Sights of a leg can be made its mandatory waypoints (a saved tour). */
  sightWaypoint?: (index: number) => SightWaypointAction | undefined;
  /** A saved tour: the ground under its closed legs is looked up too. */
  saved?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const ground = useLegGround(legs, open, saved && visualRules);
  const name = (ident: string) => airports.find((airport) => airport.ident === ident)?.name ?? '';
  const toggle = (index: number) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  const anyAltitude = legs.some((leg) => legAltitude(leg, airports, visualRules) !== undefined);

  return (
    // A narrow panel scrolls the table, not the whole panel.
    <div className="leg-table-scroll">
      <table className="leg-table">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{t(CommonKey.legsFrom)}</th>
            <th scope="col">{t(CommonKey.legsTo)}</th>
            <th scope="col" className="number">
              NM
            </th>
            <th scope="col" className="number" title={t(CommonKey.legsCourseHint)}>
              {t(CommonKey.legsCourse)}
            </th>
            <th scope="col" className="number">
              {t(CommonKey.legsTime)}
            </th>
            <th scope="col" className="number" title={t(CommonKey.legsAltitudeHint)}>
              {t(CommonKey.legsAltitude)}
            </th>
            <th scope="col">
              <span className="visually-hidden">{t(CommonKey.legsDetails)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {legs.map((leg, index) => {
            const strip = ground(index);
            const altitude = legAltitude(leg, airports, visualRules, highestGroundFeet(strip));
            const groundKnown =
              highestGroundFeet(strip) !== undefined || ('ifr' in leg && leg.ifr !== undefined);
            const simBrief = simBriefUrl(leg.from, leg.to);
            const opened = open.has(index);
            const extra = rowClass?.(index);
            return (
              <Fragment key={index}>
                {spokes !== undefined && spokes[index] !== spokes[index - 1] && (
                  <tr className="spoke-row">
                    <th scope="rowgroup" colSpan={Columns}>
                      {t(CommonKey.legsSpoke, { number: spokes[index] })}
                    </th>
                  </tr>
                )}
                <tr className={[extra, opened ? 'opened' : undefined].filter(Boolean).join(' ')}>
                  <td>
                    {index + 1}
                    <LegNote notes={notes?.get(index)} />
                  </td>
                  <td>
                    <code>{leg.from}</code> <span className="leg-name">{name(leg.from)}</span>
                  </td>
                  <td>
                    <code>{leg.to}</code> <span className="leg-name">{name(leg.to)}</span>
                    {'positioning' in leg && leg.positioning === true && (
                      <>
                        {' '}
                        <span className="muted small" title={t(CommonKey.toursPositioningHint)}>
                          ({t(CommonKey.toursPositioning)})
                        </span>
                      </>
                    )}
                    {timetableText(leg) !== null && (
                      <div className="muted small">
                        {t(CommonKey.toursTimetableFlight, { flight: timetableText(leg) })}
                      </div>
                    )}
                  </td>
                  <td className="number">{Math.round(leg.distanceNm)}</td>
                  <td className="number">{formatCourse(leg.courseMagnetic)}°</td>
                  <td className="number" title={formatDuration(leg.minutes, t)}>
                    {compactDuration(leg.minutes)}
                  </td>
                  <td className="number">
                    {altitude === undefined
                      ? '—'
                      : `${altitude.toLocaleString(i18n.language)}${groundKnown ? '' : ' *'}`}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="link"
                      aria-expanded={opened}
                      aria-label={t(CommonKey.legsDetailsOf, { number: index + 1 })}
                      onClick={() => toggle(index)}
                    >
                      {opened ? '▴' : '▾'}
                    </button>
                  </td>
                </tr>
                {opened && (
                  <tr className="leg-details">
                    <td colSpan={Columns}>
                      <p>
                        {t(CommonKey.legsTimes, {
                          depart: formatUtc(leg.departAt, i18n.language),
                          arrive: formatUtc(leg.arriveAt, i18n.language),
                        })}
                        {' · '}
                        {t(CommonKey.legsCourseTrue, { course: formatCourse(leg.courseTrue) })}
                        {' · '}
                        {alternatesText(leg, t)}
                        {simBrief !== undefined && (
                          <>
                            {' · '}
                            <a href={simBrief} target="_blank" rel="noreferrer">
                              {t(CommonKey.legsSimBrief, { from: leg.from, to: leg.to })}
                            </a>
                          </>
                        )}
                      </p>
                      {details?.(leg, index)}
                      <LegBriefing from={leg.from} to={leg.to} departureToo={index === 0}>
                        <LegSights
                          from={leg.from}
                          to={leg.to}
                          distanceNm={leg.distanceNm}
                          plannedFeet={altitude}
                          strip={strip ?? 'loading'}
                          waypoint={sightWaypoint?.(index)}
                        />
                      </LegBriefing>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
        {anyAltitude && (
          <tfoot>
            <tr>
              <td colSpan={Columns} className="muted">
                {t(CommonKey.legsAltitudeHint)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** A tour leg's timetable flight as printed; null: none (or not a tour leg). */
function timetableText(leg: RouteLeg | TourLeg): string | null {
  return 'timetable' in leg && leg.timetable !== undefined
    ? timetableFlightSummary(leg.timetable)
    : null;
}

/** A mark beside a leg's number; its warnings on hover and for screen readers. */
function LegNote({
  notes,
}: {
  notes: readonly { readonly text: string; readonly problem: boolean }[] | undefined;
}) {
  if (notes === undefined || notes.length === 0) return null;
  const text = notes.map((note) => note.text).join('\n');
  const problem = notes.some((note) => note.problem);
  return (
    <span className={problem ? 'leg-note problem' : 'leg-note'} title={text}>
      {' '}
      <span aria-hidden="true">⚠</span>
      <span className="visually-hidden">{text}</span>
    </span>
  );
}
