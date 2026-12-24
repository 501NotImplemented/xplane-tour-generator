/**
 * The tour booklet (docs/features/tour-booklet.md, "Booklet lite"): a
 * printable guide to one tour, shown at `/?booklet=<tour id>` and printed
 * to PDF by the browser or by the server's headless Chrome.
 *
 * It uses the tour view's own formatting (route-description, leg-view), so
 * its distances, courses and times are the ones the tour view shows. Its
 * parts: cover with metrics and photo, route map, legs table, a card per
 * leg (figures, airports, alternates, difficulty and advice), aircraft
 * classes, the completion checklist, and limitations with sources.
 * Figures carry a mark: S from a source, C calculated.
 *
 * When everything is loaded, `data-booklet-ready` is set on the page.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Application,
  BookletKey,
  CommonKey,
  I18nNamespace,
  LegOutcome,
  SightLimit,
  checklist,
  classFits,
  legDifficulty,
  legFactors,
  legVia,
  type AirportAbout,
  type AirportDatabaseStatus,
  type AirportDetail,
  type DifficultyFactor,
  type LegAirspaces,
  type LegReportingPoints,
  type Sight,
  type RouteStrip as RouteStripData,
  type Tour,
  type TourLeg,
  shownDescription,
} from '@xtour/core';
import { api, coverUrl } from '../api-client';
import { bookletEvent, isAfterEvent } from './booklet-event';
import { ChartLinks } from '../ChartLinks';
import { AircraftClassKeys } from '../generator-form';
import { alternatesText, formatCourse, formatDuration, formatUtc } from '../route-description';
import { RouteStripView } from '../RouteStrip';
import { formatVariation, frequencyLabel, legAltitude, runwaySurfaceKey } from '../leg-view';
import { RuleList } from '../RuleList';
import { Markdown } from '../MarkdownText';
import { briefingTextIn, briefingTitles, legBriefingIn, titleIn } from '../briefing-view';
import { legCustoms, legRuleLines, tourRuleLines } from '../rule-text';
import { AirspaceList, ReportingPointList, SightList } from '../LegSights';
import type { MapMark } from './booklet-map';
import { RouteMapSvg } from './RouteMapSvg';
import './booklet.css';

const FactorKeys: Readonly<Record<DifficultyFactor, BookletKey>> = {
  longLeg: BookletKey.factorLongLeg,
  noSuitableRunway: BookletKey.factorNoSuitableRunway,
  shortRunway: BookletKey.factorShortRunway,
  unpavedRunway: BookletKey.factorUnpavedRunway,
  highField: BookletKey.factorHighField,
  noAlternate: BookletKey.factorNoAlternate,
};

const MisfitKeys = {
  legTooLong: BookletKey.aircraftLegTooLong,
  legTooShort: BookletKey.aircraftLegTooShort,
  noRunway: BookletKey.aircraftNoRunway,
} as const;

const OutcomeKeys: Readonly<Record<LegOutcome, BookletKey>> = {
  [LegOutcome.completed]: BookletKey.checklistCompleted,
  [LegOutcome.diversion]: BookletKey.checklistDiversion,
  [LegOutcome.failed]: BookletKey.checklistFailed,
};

const FrequencyDecimals = 3;
const NoteLines = 6;
const MaxDifficulty = 5;

interface Loaded {
  readonly tour: Tour;
  readonly airports: ReadonlyMap<string, AirportDetail>;
  readonly abouts: ReadonlyMap<string, AirportAbout>;
  readonly database: AirportDatabaseStatus | undefined;
  /** Per leg, in order: undefined where the lookup failed. */
  readonly sights: readonly (readonly Sight[] | null | undefined)[];
  readonly reportingPoints: readonly (LegReportingPoints | null | undefined)[];
  readonly airspaces: readonly (LegAirspaces | null | undefined)[];
  readonly terrain: readonly (RouteStripData | null | undefined)[];
}

/**
 * Waits for a slow lookup only so long: the printed page must be ready
 * before the printer gives up. The server keeps what arrives later, so the
 * next print has it.
 */
const SlowLookupMs = 40_000;
function inTime<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('lookup took too long')), SlowLookupMs),
    ),
  ]);
}

/** A lookup that failed (undefined) is told as such; null (unknown airport) stays. */
const orFailed = <T,>(value: T | undefined): T | 'failed' =>
  value === undefined ? 'failed' : value;

/** The airports a booklet describes: each leg's destination and the first departure. */
function describedIdents(tour: Tour): string[] {
  const first = tour.legs[0]?.from;
  return [...new Set([...(first === undefined ? [] : [first]), ...tour.legs.map((leg) => leg.to)])];
}

async function loadBooklet(id: string, language: string): Promise<Loaded> {
  const tour = await api.tour(id);
  const idents = [...new Set(tour.stops.map((stop) => stop.ident))];
  const settled = async <T,>(work: Promise<T>): Promise<T | undefined> => {
    try {
      return await work;
    } catch {
      return undefined;
    }
  };
  const [details, abouts, database, sights, reportingPoints, airspaces, terrain] =
    await Promise.all([
      Promise.all(idents.map((ident) => settled(api.airport(ident)))),
      Promise.all(describedIdents(tour).map((ident) => settled(api.airportAbout(ident, language)))),
      settled(api.airportDatabase()),
      Promise.all(
        tour.legs.map((leg) =>
          leg.distanceNm > SightLimit.maxLegNm
            ? Promise.resolve([])
            : settled(inTime(api.legSights(leg.from, leg.to, language))),
        ),
      ),
      Promise.all(
        tour.legs.map((leg) => settled(inTime(api.legReportingPoints(leg.from, leg.to)))),
      ),
      Promise.all(tour.legs.map((leg) => settled(inTime(api.legAirspaces(leg.from, leg.to))))),
      Promise.all(
        tour.legs.map((leg) => settled(inTime(api.legTerrain(leg.from, leg.to, legVia(leg))))),
      ),
    ]);
  return {
    tour,
    airports: new Map(
      details.flatMap((detail) => (detail === undefined ? [] : [[detail.ident, detail] as const])),
    ),
    abouts: new Map(
      describedIdents(tour).flatMap((ident, index) => {
        const about = abouts[index];
        return about === undefined ? [] : [[ident, about] as const];
      }),
    ),
    database,
    sights,
    reportingPoints,
    airspaces,
    terrain,
  };
}

/** Each leg's sights and reporting points, for the printed route map. */
function mapMarksOf(loaded: Loaded): {
  sights: (MapMark[] | undefined)[];
  points: (MapMark[] | undefined)[];
} {
  return {
    sights: loaded.sights.map((sights) =>
      sights?.map((sight) => ({
        kind: 'sight' as const,
        name: sight.name,
        latitude: sight.latitude,
        longitude: sight.longitude,
      })),
    ),
    points: loaded.reportingPoints.map((found) =>
      found?.points.map((point) => ({
        kind: 'point' as const,
        name: point.name,
        latitude: point.latitude,
        longitude: point.longitude,
        compulsory: point.compulsory,
      })),
    ),
  };
}

const hasMarks = (loaded: Loaded): boolean =>
  loaded.sights.some((sights) => sights != null && sights.length > 0) ||
  loaded.reportingPoints.some((found) => found != null && found.points.length > 0);

/** Where a briefing's # heading sits: under the h2 of a page, the h3 of a leg card. */
const BriefingHeading = { overview: 3, leg: 4 } as const;

export function Booklet({ tourId }: { tourId: string }) {
  const { t, i18n } = useTranslation(I18nNamespace.booklet);
  const [loaded, setLoaded] = useState<Loaded | 'missing'>();
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let live = true;
    loadBooklet(tourId, i18n.language).then(
      (result) => live && setLoaded(result),
      () => live && setLoaded('missing'),
    );
    return () => {
      live = false;
    };
  }, [tourId, i18n.language]);

  useEffect(() => {
    if (typeof loaded === 'object') {
      const name = titleIn(briefingTitles(loaded.tour.briefings), loaded.tour.name, i18n.language);
      document.title = `${name} — ${t(BookletKey.title)}`;
    }
    if (loaded === 'missing' || (typeof loaded === 'object' && mapReady))
      document.body.dataset['bookletReady'] = 'true';
  }, [loaded, mapReady, t, i18n.language]);

  const onMapReady = useCallback(() => setMapReady(true), []);

  if (loaded === undefined) return <p className="booklet-message">{t(BookletKey.loading)}</p>;
  if (loaded === 'missing') return <p className="booklet-message">{t(BookletKey.notFound)}</p>;
  return <BookletPages loaded={loaded} onMapReady={onMapReady} />;
}

function BookletPages({ loaded, onMapReady }: { loaded: Loaded; onMapReady: () => void }) {
  const { t, i18n } = useTranslation(I18nNamespace.booklet);
  const { t: tc } = useTranslation();
  const { tour, airports } = loaded;
  const language = i18n.language;
  const profile = tour.aircraft.profile;
  const name = (ident: string) =>
    tour.stops.find((stop) => stop.ident === ident)?.name ?? airports.get(ident)?.name ?? '';
  const legInfo = useMemo(
    () =>
      tour.legs.map((leg) => {
        const factors = legFactors(leg, airports.get(leg.to), profile);
        return { factors, difficulty: legDifficulty(factors) };
      }),
    [tour, airports, profile],
  );
  const stopsOnMap = tour.stops.map((stop) => ({
    ident: stop.ident,
    latitude: stop.latitude,
    longitude: stop.longitude,
  }));
  const firstDeparture = tour.legs[0]?.departAt ?? tour.plannedAt;
  const event = bookletEvent(tour);
  const uniqueAirports = new Set(tour.stops.map((stop) => stop.ident)).size;

  return (
    <div className="booklet" lang={language}>
      <div className="booklet-toolbar">
        <button type="button" onClick={() => window.print()}>
          {t(BookletKey.print)}
        </button>
      </div>

      <section className="sheet cover">
        <p className="cover-kicker">{t(BookletKey.title)}</p>
        <h1>{titleIn(briefingTitles(tour.briefings), tour.name, language)}</h1>
        <p className="cover-subtitle">
          {t(BookletKey.coverSubtitle, {
            aircraft: tc(AircraftClassKeys[tour.aircraft.classId]),
            date: formatUtc(firstDeparture, language),
          })}
          {' · '}
          {t(BookletKey.coverVersion, { version: tour.version })}
        </p>
        {event !== null && (
          <p className="cover-event">
            {t(BookletKey.coverEvent)}{' '}
            {event.url === null ? (
              <strong>{event.name}</strong>
            ) : (
              <a href={event.url}>
                <strong>{event.name}</strong>
              </a>
            )}
            {event.days !== '' && ` · ${event.days}`}
            {' · '}
            {t(BookletKey.coverEventArrival, { date: formatUtc(event.arriveAt, language) })}
            {event.arrivalUrl !== null && (
              <>
                {' · '}
                <a href={event.arrivalUrl}>{t(BookletKey.coverEventProcedure)}</a>
              </>
            )}
            {isAfterEvent(event) && <> · {t(BookletKey.coverEventPast)}</>}
          </p>
        )}
        <dl className="metrics">
          <Metric label={t(BookletKey.coverLegs)} value={tour.legs.length} />
          <Metric
            label={t(BookletKey.coverDistance)}
            value={Math.round(tour.totals.totalNm).toLocaleString(language)}
          />
          <Metric
            label={t(BookletKey.coverTime)}
            value={formatDuration(tour.totals.flightMinutes, tc)}
          />
          <Metric label={t(BookletKey.coverDays)} value={tour.totals.days} />
          <Metric label={t(BookletKey.coverAirports)} value={uniqueAirports} />
        </dl>
        {tour.cover ? (
          <figure className="cover-photo">
            <img src={coverUrl(tour.id, tour.cover.version)} alt="" />
            <figcaption>
              {tour.cover.credit === '' ? tc(CommonKey.coverByAuthor) : tour.cover.credit}
            </figcaption>
          </figure>
        ) : tour.picture ? (
          <figure className="cover-photo">
            <img src={tour.picture.imageUrl} alt={tour.picture.title} />
            <figcaption>
              {t(BookletKey.coverPhoto, {
                author: tour.picture.author ?? t(BookletKey.coverUnknownAuthor),
                license: tour.picture.license,
              })}
            </figcaption>
          </figure>
        ) : (
          <RouteMapSvg stops={stopsOnMap} legs={tour.legs} />
        )}
      </section>

      <section className="sheet">
        <h2>{t(BookletKey.mapTitle)}</h2>
        <RouteMapSvg
          stops={stopsOnMap}
          legs={tour.legs}
          onReady={onMapReady}
          marks={mapMarksOf(loaded)}
        />
        <p className="caption">
          {t(BookletKey.mapCaption)}
          {hasMarks(loaded) && ` ${t(BookletKey.mapMarks)}`} {t(BookletKey.sourcesMap)}
        </p>
        <h2>{t(BookletKey.overviewTitle)}</h2>
        {tour.description !== '' && (
          <p className="description">{shownDescription(tour.description)}</p>
        )}
        {briefingTextIn(tour.briefings, language) !== undefined && (
          <Markdown
            text={briefingTextIn(tour.briefings, language) ?? ''}
            headingBase={BriefingHeading.overview}
            className="markdown briefing"
          />
        )}
        <h3>{t(BookletKey.overviewHowTitle)}</h3>
        <p>{t(BookletKey.overviewHow)}</p>
        <RuleList
          lines={tourRuleLines(tour.rules, language)}
          heading={<h3>{tc(CommonKey.rulesTitle)}</h3>}
        />
      </section>

      <section className="sheet">
        <h2>{t(BookletKey.tableTitle)}</h2>
        <table className="booklet-legs">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t(BookletKey.tableRoute)}</th>
              <th scope="col" className="number">
                {t(BookletKey.tableDistance)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableCourseTrue)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableCourseMagnetic)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableVariation)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableTime)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableAltitude)}
              </th>
              <th scope="col" className="number">
                {t(BookletKey.tableDifficulty)}
              </th>
            </tr>
          </thead>
          <tbody>
            {tour.legs.map((leg, index) => {
              const altitude = legAltitude(
                leg,
                tour.stops,
                profile.visualRules,
                loaded.terrain[index]?.highest.elevationFeet,
              );
              return (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>
                    <code>{leg.from}</code> {name(leg.from)} → <code>{leg.to}</code> {name(leg.to)}
                  </td>
                  <td className="number">{Math.round(leg.distanceNm)}</td>
                  <td className="number">{formatCourse(leg.courseTrue)}°</td>
                  <td className="number">{formatCourse(leg.courseMagnetic)}°</td>
                  <td className="number">{formatVariation(leg.variation)}</td>
                  <td className="number">{formatDuration(leg.minutes, tc)}</td>
                  <td className="number">
                    {altitude === undefined ? '—' : altitude.toLocaleString(language)}
                  </td>
                  <td className="number">{legInfo[index]?.difficulty}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td>{t(BookletKey.tableTotal)}</td>
              <td className="number">{Math.round(tour.totals.totalNm)}</td>
              <td colSpan={3} />
              <td className="number">{formatDuration(tour.totals.flightMinutes, tc)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="leg-cards">
        {tour.legs.map((leg, index) => (
          <LegCard
            key={index}
            leg={leg}
            index={index}
            name={name}
            loaded={loaded}
            factors={legInfo[index]?.factors ?? []}
            difficulty={legInfo[index]?.difficulty ?? 1}
          />
        ))}
      </section>

      <section className="sheet">
        <h2>{t(BookletKey.aircraftTitle)}</h2>
        <p>{t(BookletKey.aircraftIntro)}</p>
        <table className="booklet-aircraft">
          <thead>
            <tr>
              <th scope="col">{t(BookletKey.aircraftClass)}</th>
              <th scope="col" className="number">
                {t(BookletKey.aircraftTime)}
              </th>
              <th scope="col">{t(BookletKey.aircraftFit)}</th>
            </tr>
          </thead>
          <tbody>
            {classFits(tour.legs, [...airports.values()]).map((fit) => (
              <tr key={fit.profile.id} className={fit.profile.id === profile.id ? 'planned' : ''}>
                <td>{tc(AircraftClassKeys[fit.profile.id])}</td>
                <td className="number">{formatDuration(fit.minutes, tc)}</td>
                <td>
                  {fit.profile.id === profile.id
                    ? t(BookletKey.aircraftPlanned)
                    : fit.misfits.length === 0
                      ? t(BookletKey.aircraftSuits)
                      : fit.misfits
                          .map((entry) =>
                            t(MisfitKeys[entry.misfit], { list: entry.idents.join(', ') }),
                          )
                          .join('; ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>{t(BookletKey.checklistTitle)}</h2>
        <ul className="checklist">
          {checklist(tour).map((line) => (
            <li key={line.index}>
              <span className="box" aria-hidden="true">
                {line.outcome === null ? '☐' : line.outcome === LegOutcome.failed ? '☒' : '☑'}
              </span>{' '}
              {line.index + 1}. <code>{line.from}</code> → <code>{line.to}</code>
              {line.outcome !== null && (
                <span className="muted"> — {t(OutcomeKeys[line.outcome])}</span>
              )}
            </li>
          ))}
        </ul>
        <h3>{t(BookletKey.checklistNotes)}</h3>
        <div className="notes">
          {Array.from({ length: NoteLines }, (_, index) => (
            <div key={index} className="note-line" />
          ))}
        </div>
      </section>

      <section className="sheet sources">
        <h2>{t(BookletKey.sourcesTitle)}</h2>
        <p className="disclaimer">{t(BookletKey.sourcesDisclaimer)}</p>
        <ul>
          <li>
            {t(BookletKey.sourcesAirports, {
              date: loaded.database?.ourAirportsSnapshot ?? '—',
            })}
          </li>
          <li>{t(BookletKey.sourcesMagnetic)}</li>
          <li>{t(BookletKey.sourcesTimes, { speed: profile.cruiseKts })}</li>
          {profile.visualRules && <li>{t(BookletKey.sourcesAltitude)}</li>}
          <li>{t(BookletKey.sourcesDifficulty)}</li>
          <li>{t(BookletKey.sourcesMap)}</li>
          {tour.picture && (
            <li>
              {t(BookletKey.sourcesPhoto, {
                title: tour.picture.title,
                author: tour.picture.author ?? t(BookletKey.coverUnknownAuthor),
                license: tour.picture.license,
                date: tour.picture.retrievedAt.slice(0, 'YYYY-MM-DD'.length),
              })}
            </li>
          )}
          {[...loaded.abouts.values()].some(
            (about) => about.airport !== null || about.place !== null,
          ) && <li>{t(BookletKey.sourcesWikipedia)}</li>}
          {loaded.sights.some((sights) => sights != null && sights.length > 0) && (
            <li>{t(BookletKey.sourcesSights, { corridor: SightLimit.corridorNm })}</li>
          )}
          {loaded.reportingPoints.some((found) => found != null && found.points.length > 0) && (
            <li>{t(BookletKey.sourcesReportingPoints)}</li>
          )}
          {loaded.airspaces.some((found) => found != null && found.airspaces.length > 0) && (
            <li>{t(BookletKey.sourcesAirspaces)}</li>
          )}
          {loaded.terrain.some((strip) => strip != null) && <li>{t(BookletKey.sourcesTerrain)}</li>}
          <li>
            {t(BookletKey.sourcesMade, {
              application: Application.displayName,
              version: Application.version,
              date: new Date().toISOString().slice(0, 'YYYY-MM-DD'.length),
            })}
          </li>
        </ul>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function LegCard({
  leg,
  index,
  name,
  loaded,
  factors,
  difficulty,
}: {
  leg: TourLeg;
  index: number;
  name: (ident: string) => string;
  loaded: Loaded;
  factors: readonly DifficultyFactor[];
  difficulty: number;
}) {
  const { t, i18n } = useTranslation(I18nNamespace.booklet);
  const { t: tc } = useTranslation();
  const language = i18n.language;
  const profile = loaded.tour.aircraft.profile;
  const altitude = legAltitude(
    leg,
    loaded.tour.stops,
    profile.visualRules,
    loaded.terrain[index]?.highest.elevationFeet,
  );
  const airportsShown = index === 0 ? [leg.from, leg.to] : [leg.to];

  return (
    <article className="leg-card">
      <h3>
        {t(BookletKey.legTitle, {
          number: index + 1,
          from: `${leg.from} ${name(leg.from)}`,
          to: `${leg.to} ${name(leg.to)}`,
        })}
      </h3>
      <p className="leg-figures">
        {t(BookletKey.legFigures, {
          distance: Math.round(leg.distanceNm),
          course: formatCourse(leg.courseMagnetic),
          courseTrue: formatCourse(leg.courseTrue),
          variation: formatVariation(leg.variation),
          duration: formatDuration(leg.minutes, tc),
        })}
        <br />
        {t(BookletKey.legTimes, {
          depart: formatUtc(leg.departAt, language),
          arrive: formatUtc(leg.arriveAt, language),
        })}
        {altitude !== undefined && (
          <>
            {' · '}
            {t(BookletKey.legAltitude, { feet: altitude })}
          </>
        )}
      </p>
      <p className="difficulty">
        <span className="dots" aria-hidden="true">
          {Array.from({ length: MaxDifficulty }, (_, at) => (
            <span key={at} className={at < difficulty ? 'dot filled' : 'dot'} />
          ))}
        </span>{' '}
        <strong>{t(BookletKey.legDifficulty, { value: difficulty })}</strong>
        {' — '}
        {factors.length === 0
          ? t(BookletKey.legEasy)
          : factors.map((factor) => t(FactorKeys[factor])).join(' ')}
      </p>
      {legBriefingIn(leg.booklet, language) !== undefined && (
        <Markdown
          text={legBriefingIn(leg.booklet, language) ?? ''}
          headingBase={BriefingHeading.leg}
          className="markdown briefing"
        />
      )}
      <RuleList
        lines={legRuleLines(leg, language, legCustoms(loaded.tour, index))}
        heading={<p className="rule-heading">{tc(CommonKey.rulesLegTitle)}</p>}
      />
      <RouteStripView
        strip={orFailed(loaded.terrain[index])}
        from={leg.from}
        to={leg.to}
        plannedFeet={altitude}
        sights={loaded.sights[index] ?? []}
        heading={<p className="rule-heading">{tc(CommonKey.terrainTitle)}</p>}
      />
      <SightList
        sights={orFailed(loaded.sights[index])}
        distanceNm={leg.distanceNm}
        heading={<p className="rule-heading">{tc(CommonKey.sightsTitle)}</p>}
      />
      <ReportingPointList
        found={orFailed(loaded.reportingPoints[index])}
        heading={<p className="rule-heading">{tc(CommonKey.vrpTitle)}</p>}
      />
      <AirspaceList
        found={orFailed(loaded.airspaces[index])}
        heading={<p className="rule-heading">{tc(CommonKey.airspaceTitle)}</p>}
        from={leg.from}
        distanceNm={leg.distanceNm}
      />
      {airportsShown.map((ident) => (
        <AirportBlock
          key={ident}
          ident={ident}
          name={name(ident)}
          role={ident === leg.to ? t(BookletKey.legDestination) : t(BookletKey.legDeparture)}
          airport={loaded.airports.get(ident)}
          about={loaded.abouts.get(ident)}
        />
      ))}
      <p className="alternates">{alternatesText(leg, tc)}</p>
    </article>
  );
}

function AirportBlock({
  ident,
  name,
  role,
  airport,
  about,
}: {
  ident: string;
  name: string;
  role: string;
  airport: AirportDetail | undefined;
  about: AirportAbout | undefined;
}) {
  const { t: tc } = useTranslation();
  const runways = airport?.runways.filter((runway) => runway.kind !== 'helipad') ?? [];
  return (
    <div className="airport-block">
      <h4>
        {role}: <code>{ident}</code> {name}
      </h4>
      {airport !== undefined && (
        <p className="airport-facts">
          {tc(CommonKey.legsElevation, { feet: Math.round(airport.elevationFeet) })}
          {runways.length > 0 && (
            <>
              {' · '}
              {tc(CommonKey.legsRunways)}:{' '}
              {runways
                .map((runway) =>
                  tc(CommonKey.legsRunway, {
                    name: runway.name,
                    length: Math.round(runway.lengthMeters),
                    width: Math.round(runway.widthMeters),
                    surface: tc(runwaySurfaceKey(runway.surface)),
                  }),
                )
                .join('; ')}
            </>
          )}
          {airport.frequencies.length > 0 && (
            <>
              {' · '}
              {tc(CommonKey.legsFrequencies)}:{' '}
              {airport.frequencies
                .map(
                  (frequency) =>
                    `${frequencyLabel(frequency)} ${frequency.megahertz.toFixed(FrequencyDecimals)}`,
                )
                .join(', ')}
            </>
          )}
        </p>
      )}
      {airport !== undefined && <ChartLinks airport={airport} print />}
      {about?.airport != null && (
        <p className="wiki-extract" lang={about.airport.language}>
          <strong>{about.airport.title}.</strong> {about.airport.text}
        </p>
      )}
      {about?.place != null && (
        <p className="wiki-extract" lang={about.place.language}>
          <strong>{about.place.title}.</strong> {about.place.text}
        </p>
      )}
    </div>
  );
}
