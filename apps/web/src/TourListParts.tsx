/**
 * The parts of the tour list around the rows: how it is grouped and
 * ordered, the tours in progress at the top ("Continue"), and the groups
 * themselves, folded and unfolded, their headings kept in view.
 */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey, type TourSummary } from '@xtour/core';
import {
  OrderDescending,
  progressShare,
  TourGrouping,
  TourOrder,
  type TourGroup,
  type TourListView,
} from './tour-list-view';

const GroupingKeys: Readonly<Record<TourGrouping, CommonKey>> = {
  [TourGrouping.country]: CommonKey.toursGroupCountry,
  [TourGrouping.type]: CommonKey.toursGroupType,
  [TourGrouping.aircraft]: CommonKey.toursGroupAircraft,
  [TourGrouping.none]: CommonKey.toursGroupNone,
};

const OrderKeys: Readonly<Record<TourOrder, CommonKey>> = {
  [TourOrder.name]: CommonKey.toursOrderName,
  [TourOrder.distance]: CommonKey.toursOrderDistance,
  [TourOrder.legs]: CommonKey.toursOrderLegs,
  [TourOrder.days]: CommonKey.toursOrderDays,
  [TourOrder.updated]: CommonKey.toursOrderUpdated,
  [TourOrder.progress]: CommonKey.toursOrderProgress,
};

/** Group by, sort by, the direction, and folding every group at once. */
export function ListOrderBar({
  view,
  onView,
  folded,
  onFoldAll,
}: {
  view: TourListView;
  onView: (view: TourListView) => void;
  /** Whether any group is folded; undefined: the list has no groups. */
  folded: boolean | undefined;
  onFoldAll: (fold: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="list-order">
      <label>
        {t(CommonKey.toursGroupBy)}
        <select
          value={view.grouping}
          onChange={(event) => onView({ ...view, grouping: event.target.value as TourGrouping })}
        >
          {Object.values(TourGrouping).map((grouping) => (
            <option key={grouping} value={grouping}>
              {t(GroupingKeys[grouping])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t(CommonKey.toursSort)}
        <select
          value={view.order}
          onChange={(event) => {
            const order = event.target.value as TourOrder;
            // Each order starts in its natural direction: the newest first.
            onView({ ...view, order, descending: OrderDescending[order] });
          }}
        >
          {Object.values(TourOrder).map((order) => (
            <option key={order} value={order}>
              {t(OrderKeys[order])}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="order-direction"
        title={t(view.descending ? CommonKey.toursDescending : CommonKey.toursAscending)}
        aria-label={t(view.descending ? CommonKey.toursDescending : CommonKey.toursAscending)}
        onClick={() => onView({ ...view, descending: !view.descending })}
      >
        {view.descending ? '↓' : '↑'}
      </button>
      {folded !== undefined && (
        <button type="button" className="link" onClick={() => onFoldAll(!folded)}>
          {t(folded ? CommonKey.toursExpandAll : CommonKey.toursCollapseAll)}
        </button>
      )}
    </div>
  );
}

/** The tours in progress, with where each one stands. */
export function ContinueBlock({
  tours,
  onOpen,
}: {
  tours: readonly TourSummary[];
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (tours.length === 0) return null;
  return (
    <section className="continue-block" aria-labelledby="continue-heading">
      <h3 id="continue-heading">{t(CommonKey.toursContinue)}</h3>
      <ul>
        {tours.map((tour) => {
          const flown = tour.legsFlown ?? 0;
          return (
            <li key={tour.id}>
              <button type="button" className="link" onClick={() => onOpen(tour.id)}>
                {tour.favorite && '★ '}
                {tour.name}
              </button>
              <progress
                max={1}
                value={progressShare(tour)}
                aria-label={t(CommonKey.toursContinueFlown, { flown, count: tour.legs })}
                title={t(CommonKey.toursContinueFlown, { flown, count: tour.legs })}
              />
              <span className="muted small">
                {tour.nextLeg === undefined
                  ? t(CommonKey.toursContinueFlown, { flown, count: tour.legs })
                  : t(CommonKey.toursContinueLeg, {
                      number: tour.nextLeg.index + 1,
                      count: tour.legs,
                      from: tour.nextLeg.from,
                      to: tour.nextLeg.to,
                    })}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A group with its heading, folded or not; a continent holds its countries. */
export function TourGroupView({
  group,
  depth,
  folded,
  onFold,
  row,
}: {
  group: TourGroup;
  depth: number;
  folded: ReadonlySet<string>;
  onFold: (id: string) => void;
  row: (tour: TourSummary) => ReactNode;
}) {
  const content = (
    <>
      {group.tours.length > 0 && <ul className="tour-list">{group.tours.map(row)}</ul>}
      {group.groups.map((inner) => (
        <TourGroupView
          key={inner.id}
          group={inner}
          depth={depth + 1}
          folded={folded}
          onFold={onFold}
          row={row}
        />
      ))}
    </>
  );
  if (group.heading === null) return <div className="tour-group">{content}</div>;
  const open = !folded.has(group.id);
  const Heading = depth === 0 ? 'h3' : 'h4';
  return (
    <div className={`tour-group depth-${depth}`}>
      <Heading className="tour-group-heading">
        <button type="button" aria-expanded={open} onClick={() => onFold(group.id)}>
          <span aria-hidden="true">{open ? '▾' : '▸'}</span> {group.heading}{' '}
          <span className="count">{group.count}</span>
        </button>
      </Heading>
      {open && content}
    </div>
  );
}
