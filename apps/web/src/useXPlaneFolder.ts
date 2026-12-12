/**
 * Choosing the X-Plane folder from wherever the app asks for it: the
 * Windows dialog, then the folder is kept and the app starts using it at
 * once (the new state comes with the X-Plane and airport events).
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CommonKey } from '@xtour/core';
import { api } from './api-client';

export interface XPlaneFolderPicker {
  readonly pick: () => Promise<void>;
  readonly busy: boolean;
  /** Why the last pick was not kept, in the pilot's language. */
  readonly error: string | undefined;
}

export function useXPlaneFolder(): XPlaneFolderPicker {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const pick = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const current = await api.pathSettings();
      const { path: picked } = await api.pickPath({
        kind: 'folder',
        title: t(CommonKey.pathsPickXPlane),
        initial: current.xplane ?? current.xplaneInUse ?? null,
      });
      if (picked === null) return;
      try {
        await api.setPaths({
          logbook: current.logbook,
          aircraftProfiles: current.aircraftProfiles,
          xplane: picked,
        });
      } catch {
        setError(t(CommonKey.pathsNotXPlane));
      }
    } catch {
      setError(t(CommonKey.pathsPickFailed));
    } finally {
      setBusy(false);
    }
  };

  return { pick, busy, error };
}
