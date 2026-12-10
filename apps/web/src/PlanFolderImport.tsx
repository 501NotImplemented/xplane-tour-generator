/**
 * A tour from a folder of flight plans the pilot put together (plan, "Tour
 * from a folder of plans"): the folder is picked (Windows' dialog, the
 * browser's elsewhere) or dropped on the button; the server puts the legs
 * in the order flown and the preview shows each tour of the folder to look
 * over: its name, the legs' order, the gaps joined by positioning legs, the
 * aircraft, the legs the logbooks have flown already, the tour made of the
 * folder before.
 */
import { useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AircraftClassId, CommonKey, TourLimit } from '@xtour/core';
import { AircraftClassSelect } from './AircraftClassSelect';
import {
  api,
  type ImportWarning,
  type PlanFolderChoice,
  type PlanFolderPreview,
  type PlanFolderSource,
  type PlanFolderTour,
} from './api-client';
import { AircraftClassKeys } from './generator-form';
import { errorText } from './error-text';
import { folderOfDrop, folderOfFileList } from './folder-files';
import { loadMyAircraft, myAircraftChosen } from './my-aircraft';
import type { Tour } from '@xtour/core';

const LastFolderKey = 'xtour.planFolder';
/** Windows has the app's own folder dialog (a whole path, to know the folder again). */
const NativeDialog = /Win/i.test(navigator.userAgent);

type Draft = Omit<PlanFolderChoice, 'profileId'> & {
  readonly include: boolean;
  /** The aircraft profile to check runways with; null: the class alone. */
  readonly profileId: string | null;
};

const lastFolder = (): string | null => {
  try {
    return localStorage.getItem(LastFolderKey);
  } catch {
    return null;
  }
};

/** Each tour as the preview suggests it, My aircraft first when the pilot picked one. */
function draftOf(tour: PlanFolderTour): Draft {
  const mine = myAircraftChosen() ? loadMyAircraft() : undefined;
  const profileId = mine === undefined ? tour.profileId : mine.profileId;
  return {
    include: true,
    folder: tour.folder,
    name: tour.existing?.sameFolder === true ? tour.existing.name : tour.suggestedName,
    description: tour.description,
    legs: tour.legs.map((leg) => leg.id),
    aircraftClass: mine?.aircraftClass ?? tour.aircraftClass ?? AircraftClassId.lightPiston,
    profileId,
    positioning: true,
    markFlown: true,
    update: true,
  };
}

/** Where the legs in this order do not join: the index of each leg a leg is added before. */
function gapsOf(tour: PlanFolderTour, ids: readonly string[]): Set<number> {
  const byId = new Map(tour.legs.map((leg) => [leg.id, leg]));
  const gaps = new Set<number>();
  ids.forEach((id, index) => {
    const before = byId.get(ids[index - 1] ?? '');
    if (before !== undefined && byId.get(id)?.from !== before.to) gaps.add(index);
  });
  return gaps;
}

export function PlanFolderImport({
  onImported,
  onError,
}: {
  readonly onImported: (tour: Tour, warnings: readonly ImportWarning[], count: number) => void;
  readonly onError: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [source, setSource] = useState<PlanFolderSource>();
  const [split, setSplit] = useState(true);
  const [preview, setPreview] = useState<PlanFolderPreview>();
  const [drafts, setDrafts] = useState<readonly Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const look = async (next: PlanFolderSource, splitAtAirports: boolean): Promise<void> => {
    setBusy(true);
    try {
      const shown = await api.previewPlanFolder({ ...next, splitAtAirports });
      if (shown.tours.length === 0) {
        onError(t(CommonKey.planFolderEmpty, { name: shown.name }));
        return;
      }
      setSource(next);
      setPreview(shown);
      setDrafts(shown.tours.map(draftOf));
      if ('folder' in next) {
        try {
          localStorage.setItem(LastFolderKey, next.folder);
        } catch {
          // Storage refused: the dialog starts elsewhere next time.
        }
      }
    } catch (failure) {
      onError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const pickNative = async (): Promise<void> => {
    try {
      const { path } = await api.pickPath({
        kind: 'folder',
        title: t(CommonKey.planFolderPick),
        initial: lastFolder(),
      });
      if (path !== null) await look({ folder: path }, split);
    } catch (failure) {
      onError(errorText(failure, t));
    }
  };

  const drop = async (event: DragEvent<HTMLElement>): Promise<void> => {
    event.preventDefault();
    setDragging(false);
    const folder = await folderOfDrop(event.dataTransfer.items);
    if (folder === undefined) onError(t(CommonKey.planFolderDropOne));
    else await look(folder, split);
  };

  const close = (): void => {
    setPreview(undefined);
    setSource(undefined);
    setDrafts([]);
  };

  const change = (index: number, next: Partial<Draft>): void =>
    setDrafts(drafts.map((draft, at) => (at === index ? { ...draft, ...next } : draft)));

  const chosen = drafts.filter((draft) => draft.include);
  const ready =
    chosen.length > 0 && chosen.every((draft) => draft.name.trim() !== '' && draft.legs.length > 0);

  const submit = async (): Promise<void> => {
    if (source === undefined || !ready) return;
    setBusy(true);
    try {
      const { results } = await api.importPlanFolder({
        ...source,
        splitAtAirports: split,
        tours: chosen.map((draft) => ({
          folder: draft.folder,
          name: draft.name.trim(),
          description: draft.description,
          legs: draft.legs,
          aircraftClass: draft.aircraftClass,
          positioning: draft.positioning,
          markFlown: draft.markFlown,
          update: draft.update,
          ...(draft.profileId === null ? {} : { profileId: draft.profileId }),
        })),
      });
      const first = results[0];
      close();
      if (first !== undefined)
        onImported(
          first.tour,
          results.flatMap((result) => result.warnings),
          results.length,
        );
    } catch (failure) {
      onError(errorText(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const dropZone = {
    onDragOver: (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event: DragEvent<HTMLElement>) => void drop(event),
  };

  return (
    <>
      {NativeDialog ? (
        <button
          type="button"
          className={dragging ? 'dragging' : undefined}
          disabled={busy}
          title={t(CommonKey.planFolderHint)}
          onClick={() => void pickNative()}
          {...dropZone}
        >
          {t(CommonKey.planFolderButton)}
        </button>
      ) : (
        <label
          className={`file-button${dragging ? ' dragging' : ''}`}
          title={t(CommonKey.planFolderHint)}
          {...dropZone}
        >
          {t(CommonKey.planFolderButton)}
          <input
            type="file"
            // The browser's folder dialog: every file below the folder.
            {...{ webkitdirectory: '' }}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              if (files.length > 0)
                void folderOfFileList(files).then((folder) => look(folder, split));
            }}
          />
        </label>
      )}
      {preview !== undefined && (
        <form
          className="lnm-import plan-folder"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p>
            <strong>{preview.folder ?? preview.name}</strong>{' '}
            <label>
              <input
                type="checkbox"
                checked={split}
                disabled={busy}
                onChange={(event) => {
                  setSplit(event.target.checked);
                  if (source !== undefined) void look(source, event.target.checked);
                }}
              />{' '}
              {t(CommonKey.planFolderSplit)}
            </label>
          </p>
          {preview.tours.map((tour, index) => {
            const draft = drafts[index];
            if (draft === undefined) return null;
            return (
              <FolderTour
                key={tour.folder}
                tour={tour}
                draft={draft}
                many={preview.tours.length > 1}
                busy={busy}
                onChange={(next) => change(index, next)}
              />
            );
          })}
          <button type="submit" className="primary" disabled={busy || !ready}>
            {t(CommonKey.planFolderSubmit, { count: chosen.length })}
          </button>{' '}
          <button type="button" disabled={busy} onClick={close}>
            {t(CommonKey.dialogCancel)}
          </button>
        </form>
      )}
    </>
  );
}

function FolderTour({
  tour,
  draft,
  many,
  busy,
  onChange,
}: {
  readonly tour: PlanFolderTour;
  readonly draft: Draft;
  readonly many: boolean;
  readonly busy: boolean;
  readonly onChange: (next: Partial<Draft>) => void;
}) {
  const { t } = useTranslation();
  const byId = new Map(tour.legs.map((leg, index) => [leg.id, { leg, index }]));
  const flownAt = new Map(tour.flown.map((entry) => [entry.leg, entry.date]));
  const gaps = gapsOf(tour, draft.legs);
  const pairs = draft.legs.map((id) => {
    const leg = byId.get(id)?.leg;
    return leg === undefined ? '' : `${leg.from}-${leg.to}`;
  });
  const twice = new Set(pairs.filter((pair, index) => pairs.indexOf(pair) !== index));
  const flown = draft.legs.filter((id) => flownAt.has(byId.get(id)?.index ?? -1)).length;
  const removed = tour.legs.length - draft.legs.length;

  const move = (index: number, by: number): void => {
    const next = [...draft.legs];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(index + by, 0, moved);
    onChange({ legs: next });
  };

  return (
    <fieldset className="plan-folder-tour" disabled={busy || !draft.include}>
      <legend>
        {many && (
          <input
            type="checkbox"
            checked={draft.include}
            disabled={busy}
            aria-label={t(CommonKey.planFolderInclude, { folder: tour.folder })}
            onChange={(event) => onChange({ include: event.target.checked })}
          />
        )}{' '}
        {tour.folder === '' ? t(CommonKey.planFolderThis) : tour.folder} ·{' '}
        {t(CommonKey.planFolderLegs, { count: draft.legs.length })}
      </legend>
      {tour.existing !== null &&
        (tour.existing.sameFolder ? (
          <p>
            <label>
              <input
                type="checkbox"
                checked={draft.update}
                onChange={(event) =>
                  onChange({
                    update: event.target.checked,
                    name: event.target.checked
                      ? (tour.existing?.name ?? draft.name)
                      : tour.suggestedName,
                  })
                }
              />{' '}
              {tour.existing.legsFlown === 0
                ? t(CommonKey.planFolderUpdateNone, { name: tour.existing.name })
                : t(CommonKey.planFolderUpdate, {
                    name: tour.existing.name,
                    count: tour.existing.legsFlown,
                  })}
            </label>
          </p>
        ) : (
          <p className="warning small">
            {t(CommonKey.planFolderAlready, { name: tour.existing.name })}
          </p>
        ))}
      <p>
        <label>
          {t(CommonKey.lnmImportName)}{' '}
          <input
            value={draft.name}
            required
            maxLength={TourLimit.maxNameLength}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </label>
      </p>
      <p>
        <label className="plan-folder-description">
          {t(CommonKey.planFolderDescription)}
          <textarea
            rows={2}
            value={draft.description}
            maxLength={TourLimit.maxDescriptionLength}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </label>
      </p>
      <p className="muted small">{t(CommonKey.planFolderOrder)}</p>
      <ol className="plan-folder-legs">
        {draft.legs.map((id, index) => {
          const found = byId.get(id);
          if (found === undefined) return null;
          const { leg } = found;
          const before = byId.get(draft.legs[index - 1] ?? '')?.leg;
          const date = flownAt.get(found.index);
          return (
            <li key={id}>
              {gaps.has(index) && before !== undefined && (
                <div className="muted small plan-folder-gap">
                  {t(draft.positioning ? CommonKey.planFolderGap : CommonKey.planFolderGapLeg, {
                    from: before.to,
                    to: leg.from,
                  })}
                </div>
              )}
              <span title={leg.file}>
                {leg.from} → {leg.to}
                {leg.fromName !== '' && (
                  <span className="muted">
                    {' '}
                    ({leg.fromName} → {leg.toName})
                  </span>
                )}
              </span>{' '}
              {twice.has(`${leg.from}-${leg.to}`) && (
                <span className="chip warning">{t(CommonKey.planFolderTwice)}</span>
              )}{' '}
              {date !== undefined && (
                <span className="chip">{t(CommonKey.planFolderFlownOn, { date })}</span>
              )}{' '}
              <button
                type="button"
                className="link"
                disabled={index === 0}
                aria-label={t(CommonKey.lnmImportUp, { file: leg.file })}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="link"
                disabled={index === draft.legs.length - 1}
                aria-label={t(CommonKey.lnmImportDown, { file: leg.file })}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="link"
                disabled={draft.legs.length === 1}
                aria-label={t(CommonKey.planFolderRemove, { file: leg.file })}
                onClick={() => onChange({ legs: draft.legs.filter((other) => other !== id) })}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ol>
      {removed > 0 && (
        <p className="muted small">
          {t(CommonKey.planFolderRemoved, { count: removed })}{' '}
          <button
            type="button"
            className="link"
            onClick={() => onChange({ legs: tour.legs.map((leg) => leg.id) })}
          >
            {t(CommonKey.planFolderRestore)}
          </button>
        </p>
      )}
      <p>
        <AircraftClassSelect
          value={draft.aircraftClass}
          // A class picked by hand: no profile of another class.
          onChange={(aircraftClass) => onChange({ aircraftClass, profileId: null })}
        />
        {tour.aircraftType !== null && (
          <span className="muted small">
            {' '}
            {tour.aircraftClass === null
              ? t(CommonKey.planFolderTypeUnknown, { type: tour.aircraftType })
              : t(CommonKey.planFolderType, {
                  type: tour.aircraftType,
                  aircraft: tour.profileName ?? t(AircraftClassKeys[tour.aircraftClass]),
                })}
          </span>
        )}
      </p>
      {gaps.size > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={draft.positioning}
              onChange={(event) => onChange({ positioning: event.target.checked })}
            />{' '}
            {t(CommonKey.planFolderPositioning, { count: gaps.size })}
          </label>
        </p>
      )}
      {flown > 0 && (
        <p>
          <label>
            <input
              type="checkbox"
              checked={draft.markFlown}
              onChange={(event) => onChange({ markFlown: event.target.checked })}
            />{' '}
            {t(CommonKey.planFolderMarkFlown, { count: flown })}
          </label>
        </p>
      )}
      {tour.skipped.length > 0 && (
        <p className="muted small" title={tour.skipped.join('\n')}>
          {t(CommonKey.planFolderSkipped, { count: tour.skipped.length })}
        </p>
      )}
      {tour.failed.map((failure) => (
        <p key={failure.file} className="warning small">
          {failure.file}: {failure.message}
        </p>
      ))}
    </fieldset>
  );
}
