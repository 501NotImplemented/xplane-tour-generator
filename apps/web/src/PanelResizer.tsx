/**
 * The edge between the side panel and the map: drag it, or focus it and
 * use the arrow keys, to make the panel wider or narrower; a double click
 * brings back the usual width.
 */
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { PanelWidth, clampPanelWidth, savedPanelWidth } from './panel-width';

export function usePanelWidth(): readonly [number, (width: number) => void] {
  const [width, setWidth] = useState(() =>
    clampPanelWidth(savedPanelWidth(readSaved()), window.innerWidth),
  );
  useEffect(() => {
    const fit = () => setWidth((current) => clampPanelWidth(current, window.innerWidth));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const change = (next: number) => {
    const fitted = clampPanelWidth(next, window.innerWidth);
    setWidth(fitted);
    try {
      localStorage.setItem(PanelWidth.storageKey, String(fitted));
    } catch {
      // Not kept: the width still changes for this visit.
    }
  };
  return [width, change];
}

function readSaved(): string | null {
  try {
    return localStorage.getItem(PanelWidth.storageKey);
  } catch {
    return null;
  }
}

export function PanelResizer({
  width,
  onWidth,
}: {
  readonly width: number;
  readonly onWidth: (width: number) => void;
}) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const left = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
    onWidth(event.clientX - left);
  };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragging(false);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? PanelWidth.bigStep : PanelWidth.step;
    if (event.key === 'ArrowLeft') onWidth(width - step);
    else if (event.key === 'ArrowRight') onWidth(width + step);
    else if (event.key === 'Home') onWidth(PanelWidth.min);
    else if (event.key === 'End') onWidth(window.innerWidth);
    else return;
    event.preventDefault();
  };

  return (
    <div
      className={dragging ? 'panel-resizer dragging' : 'panel-resizer'}
      role="separator"
      aria-orientation="vertical"
      aria-label={t(CommonKey.appPanelWidth)}
      aria-valuenow={width}
      aria-valuemin={PanelWidth.min}
      aria-valuemax={Math.max(PanelWidth.min, window.innerWidth - PanelWidth.mapMin)}
      title={t(CommonKey.appPanelWidthHint)}
      tabIndex={0}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={() => onWidth(PanelWidth.initial)}
      onKeyDown={key}
    />
  );
}
