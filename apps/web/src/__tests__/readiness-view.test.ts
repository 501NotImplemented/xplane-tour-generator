import { describe, expect, it } from 'vitest';
import {
  AirportDatabaseState,
  type AirportDatabaseStatus,
  type XPlaneLinkStatus,
} from '@xtour/core';
import { needsSetup, planBlock, PlanBlock } from '../readiness-view';

const xplane = (installationPath: string | null, pluginInstalled = true) =>
  ({ installationPath, pluginInstalled }) as XPlaneLinkStatus;
const airports = (state: AirportDatabaseState, airportCount = 0) =>
  ({ state, airportCount, progress: null }) as AirportDatabaseStatus;

describe('planBlock', () => {
  it('says nothing until both states are known', () => {
    expect(planBlock(undefined, airports(AirportDatabaseState.unavailable))).toBeUndefined();
    expect(planBlock(xplane(null), undefined)).toBeUndefined();
  });

  it('needs the X-Plane folder when none is known and there are no airports', () => {
    expect(planBlock(xplane(null), airports(AirportDatabaseState.unavailable))).toBe(
      PlanBlock.noFolder,
    );
  });

  it('waits while the airports are read, and says when reading failed', () => {
    expect(planBlock(xplane('X'), airports(AirportDatabaseState.importing))).toBe(
      PlanBlock.reading,
    );
    expect(planBlock(xplane('X'), airports(AirportDatabaseState.ready))).toBe(PlanBlock.reading);
    expect(planBlock(xplane('X'), airports(AirportDatabaseState.failed))).toBe(PlanBlock.failed);
  });

  it('lets the pilot plan with airports read before, even while they are read again', () => {
    expect(planBlock(xplane('X'), airports(AirportDatabaseState.ready, 38886))).toBeUndefined();
    expect(planBlock(xplane('X'), airports(AirportDatabaseState.importing, 38886))).toBeUndefined();
    expect(planBlock(xplane(null), airports(AirportDatabaseState.ready, 38886))).toBeUndefined();
  });
});

describe('needsSetup', () => {
  it('marks Settings while X-Plane, the plugin or the airports are missing', () => {
    expect(needsSetup(xplane(null), airports(AirportDatabaseState.unavailable))).toBe(true);
    expect(needsSetup(xplane('X', false), airports(AirportDatabaseState.ready, 1))).toBe(true);
    expect(needsSetup(xplane('X'), airports(AirportDatabaseState.failed, 1))).toBe(true);
    expect(needsSetup(xplane('X'), airports(AirportDatabaseState.importing))).toBe(false);
    expect(needsSetup(xplane('X'), airports(AirportDatabaseState.ready, 1))).toBe(false);
  });
});
