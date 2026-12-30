/**
 * What a plan does with airports whose scenery is downloaded, not installed:
 * prefers them, stops nowhere else, or ignores them. Shown only when a
 * folder is chosen, or when the plan already says something else than usual.
 */
import { useTranslation } from 'react-i18next';
import { CommonKey, FolderScenery } from '@xtour/core';
import { LabelText } from './HintTip';
import { useSceneryFolders } from './scenery-folders';
import { FolderSceneryKeys } from './scenery-folders-view';

export function FolderScenerySelect({
  value,
  onChange,
}: {
  readonly value: FolderScenery;
  readonly onChange: (value: FolderScenery) => void;
}) {
  const { t } = useTranslation();
  const { status } = useSceneryFolders();
  if ((status?.folders.length ?? 0) === 0 && value === FolderScenery.prefer) return null;
  return (
    <label className="folder-scenery-field">
      <LabelText text={t(CommonKey.foldersChoice)} hint={t(CommonKey.foldersChoiceHint)} />
      <select value={value} onChange={(event) => onChange(event.target.value as FolderScenery)}>
        {Object.values(FolderScenery).map((choice) => (
          <option key={choice} value={choice}>
            {t(FolderSceneryKeys[choice])}
          </option>
        ))}
      </select>
    </label>
  );
}
