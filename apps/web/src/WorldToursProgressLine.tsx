/**
 * A line above the tour list while the app adds the World VFR tours that
 * come with it (at the first start after an update): a turning ring and how
 * many are in, so an empty or growing list does not look broken.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LoaderCircle } from 'lucide-react';
import { CommonKey, ServerEvent, type WorldToursProgress } from '@xtour/core';

export function WorldToursProgressLine({ events }: { readonly events?: EventSource | undefined }) {
  const { t } = useTranslation();
  const [progress, setProgress] = useState<WorldToursProgress>();
  useEffect(() => {
    if (events === undefined) return undefined;
    const listener = (event: MessageEvent<string>) => {
      const next = JSON.parse(event.data) as WorldToursProgress;
      setProgress(next.finished ? undefined : next);
    };
    events.addEventListener(ServerEvent.worldTours, listener);
    return () => events.removeEventListener(ServerEvent.worldTours, listener);
  }, [events]);
  if (progress === undefined) return null;
  return (
    <p className="world-tours-progress" role="status">
      <LoaderCircle aria-hidden="true" className="spin busy-ring" />
      {t(CommonKey.toursWorldAdding, { done: progress.done, total: progress.total })}
    </p>
  );
}
