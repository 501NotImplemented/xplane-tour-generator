/**
 * Tells the pilot about badges as they come (awards slice 3): after the
 * app opens and after each recorded flight, one note at the panel's foot
 * with the levels reached since the last look. The first look ever only
 * says how many badges the past flights had already earned.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { badgeLevelKey, CommonKey, type BadgesResponse } from '@xtour/core';
import { api } from './api-client';
import { useToast } from './Toast';

export function BadgeNews({ lastFlightId }: { lastFlightId: string | undefined }) {
  const { t } = useTranslation();
  const toast = useToast();
  // The server tells each level once: an answer is never dropped, so the
  // texts are read when it comes, not when the look began.
  const tell = useRef<(result: BadgesResponse) => void>(() => undefined);
  tell.current = (result) => {
    if (result.alreadyHad !== null && result.alreadyHad > 0) {
      toast({ text: t(CommonKey.badgesAlreadyHad, { count: result.alreadyHad }) });
      void api
        .badgesSeen(
          result.badges.flatMap((badge) =>
            badge.earned.map((level) => badgeLevelKey(badge.id, level.level)),
          ),
        )
        .catch(() => undefined);
      return;
    }
    if (result.fresh.length === 0) return;
    toast({
      text: t(CommonKey.badgesNew, { count: result.fresh.length }),
      details: result.fresh.map((level) =>
        t(CommonKey.badgesLevelLine, { name: t(`badges.${level.id}.name`), level: level.level }),
      ),
    });
    void api
      .badgesSeen(result.fresh.map((level) => badgeLevelKey(level.id, level.level)))
      .catch(() => undefined);
  };
  useEffect(() => {
    api.badges().then(
      (result) => tell.current(result),
      // Badges are a bonus: a failure here is not worth a note.
      () => undefined,
    );
  }, [lastFlightId]);
  return null;
}
