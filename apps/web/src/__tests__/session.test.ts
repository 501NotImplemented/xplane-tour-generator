import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as SessionModule from '../session';

// The module keeps its state for the page's lifetime; each test gets a fresh copy.
let session: typeof SessionModule;
beforeEach(async () => {
  vi.resetModules();
  session = await import('../session');
});

describe('session expiry', () => {
  it('stays valid while the server reports the start it had when the page opened', () => {
    session.noteServerStart(1000);
    session.noteServerStart(1000);
    expect(session.isSessionExpired()).toBe(false);
  });

  it('expires when the server reports a later start', () => {
    session.noteServerStart(1000);
    session.noteServerStart(2000);
    expect(session.isSessionExpired()).toBe(true);
  });

  it('expires when the server refuses the token', () => {
    session.markSessionExpired();
    expect(session.isSessionExpired()).toBe(true);
  });
});
