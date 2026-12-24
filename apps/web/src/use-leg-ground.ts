/**
 * The ground under the legs of a table, for their suggested altitudes and
 * the strip of an opened leg. An opened leg is looked up at once. The
 * closed legs of a saved tour of up to `AutomaticLegs` legs follow one by
 * one: the elevation service takes about five legs a minute, and the
 * server keeps each for good. Longer tours and routes not saved yet have
 * only their opened legs looked up.
 */
import { useEffect, useRef, useState } from 'react';
import { legVia, type GeoPoint, type RouteLeg, type RouteStrip } from '@xtour/core';
import { api } from './api-client';
import type { Loading } from './LegSights';

const AutomaticLegs = 20;

type GroundLeg = RouteLeg & Parameters<typeof legVia>[0];

const groundKey = (leg: RouteLeg, via: readonly GeoPoint[]): string =>
  [
    `${leg.from}_${leg.to}_${leg.distanceNm}`,
    ...via.map((point) => `${point.latitude},${point.longitude}`),
  ].join(';');

/** The ground of each leg by its index; undefined: not looked up. */
export function useLegGround(
  legs: readonly GroundLeg[],
  opened: ReadonlySet<number>,
  /** Closed legs are looked up too: a saved tour with suggested altitudes. */
  ahead: boolean,
): (index: number) => Loading<RouteStrip | null> | undefined {
  const [found, setFound] = useState<ReadonlyMap<string, Loading<RouteStrip | null>>>(new Map());
  const asked = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const all = ahead && legs.length <= AutomaticLegs;
  useEffect(() => {
    let stopped = false;
    const look = async (leg: GroundLeg): Promise<void> => {
      const via = legVia(leg);
      const key = groundKey(leg, via);
      if (asked.current.has(key)) return;
      asked.current.add(key);
      const keep = (strip: Loading<RouteStrip | null>) => {
        if (live.current) setFound((current) => new Map(current).set(key, strip));
      };
      keep('loading');
      try {
        keep(await api.legTerrain(leg.from, leg.to, via));
      } catch {
        // Asked again when a leg is next opened.
        asked.current.delete(key);
        keep('failed');
      }
    };
    for (const index of opened) {
      const leg = legs[index];
      if (leg !== undefined) void look(leg);
    }
    const lookAhead = async (): Promise<void> => {
      for (const leg of legs) {
        if (stopped) return;
        // A leg with an IFR route flies its planned level.
        if (leg.ifr === undefined) await look(leg);
      }
    };
    if (all) void lookAhead();
    return () => {
      stopped = true;
    };
  }, [legs, opened, all]);

  return (index) => {
    const leg = legs[index];
    return leg === undefined ? undefined : found.get(groundKey(leg, legVia(leg)));
  };
}

/** The highest ground of a strip that has loaded. */
export const highestGroundFeet = (
  strip: Loading<RouteStrip | null> | undefined,
): number | undefined =>
  strip === undefined || strip === 'loading' || strip === 'failed'
    ? undefined
    : strip?.highest.elevationFeet;
