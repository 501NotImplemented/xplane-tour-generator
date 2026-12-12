/**
 * One line at the top of Planning while there are no airports to plan
 * with: X-Plane not found, its airports still being read, or the reading
 * failed. It says why and offers the one step that helps; the full list of
 * steps stays in Settings (Getting ready).
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, type AirportDatabaseStatus, type XPlaneLinkStatus } from '@xtour/core';
import { planBlock, PlanBlock } from './readiness-view';
import { useXPlaneFolder } from './useXPlaneFolder';

export function PlanReadiness({
  xplane,
  airports,
  onOpenAirports,
}: {
  readonly xplane: XPlaneLinkStatus | undefined;
  readonly airports: AirportDatabaseStatus | undefined;
  readonly onOpenAirports: () => void;
}) {
  const { t } = useTranslation();
  const folder = useXPlaneFolder();
  const block = planBlock(xplane, airports);
  if (block === undefined || airports === undefined) return null;

  if (block === PlanBlock.noFolder)
    return (
      <div className="plan-readiness" role="alert">
        <p>{t(CommonKey.readyPlanFolder)}</p>
        <button
          type="button"
          className="primary"
          disabled={folder.busy}
          onClick={() => void folder.pick()}
        >
          {t(CommonKey.readyXPlaneAction)}
        </button>
        {folder.error !== undefined && <p className="error">{folder.error}</p>}
      </div>
    );
  if (block === PlanBlock.failed)
    return (
      <div className="plan-readiness" role="alert">
        <p>{t(CommonKey.readyPlanFailed)}</p>
        <button type="button" onClick={onOpenAirports}>
          {t(CommonKey.readyAirportsAction)}
        </button>
      </div>
    );
  return (
    <div className="plan-readiness" role="status">
      <p>{t(CommonKey.readyPlanReading, airports.progress ?? { done: 0, total: '…' })}</p>
    </div>
  );
}
