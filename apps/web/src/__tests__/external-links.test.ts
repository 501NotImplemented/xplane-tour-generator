import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api-client';
import { clickedExternalUrl, externalUrl, openExternal } from '../external-links';

const origin = 'http://127.0.0.1:47615';
const ivao = 'https://fpl.ivao.aero/flight-plans/create?flightPlan=eyJ9%3D';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('externalUrl', () => {
  it('finds links to other sites', () => {
    expect(externalUrl(ivao, origin)).toBe(ivao);
  });

  it("leaves the app's own pages, files and other schemes alone", () => {
    expect(externalUrl('/?booklet=1&lang=uk', origin)).toBeUndefined();
    expect(externalUrl(`${origin}/api/tours/1/package`, origin)).toBeUndefined();
    expect(externalUrl('#legs', origin)).toBeUndefined();
    expect(externalUrl('blob:http://127.0.0.1:47615/1', origin)).toBeUndefined();
    expect(externalUrl('mailto:a@example.com', origin)).toBeUndefined();
  });
});

describe('clickedExternalUrl', () => {
  const click = (extra: object = {}) => ({
    defaultPrevented: false,
    button: 0,
    // An icon or a word inside the link.
    target: { closest: () => ({ getAttribute: () => ivao }) } as unknown as EventTarget,
    ...extra,
  });

  it('takes the main and the middle button', () => {
    expect(clickedExternalUrl(click(), origin)).toBe(ivao);
    expect(clickedExternalUrl(click({ button: 1 }), origin)).toBe(ivao);
    expect(clickedExternalUrl(click({ button: 2 }), origin)).toBeUndefined();
  });

  it('leaves clicks outside links, and those already handled', () => {
    expect(clickedExternalUrl(click({ target: { closest: () => null } }), origin)).toBeUndefined();
    expect(clickedExternalUrl(click({ defaultPrevented: true }), origin)).toBeUndefined();
  });
});

describe('openExternal', () => {
  it('asks the server, and opens a window only when that fails', async () => {
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    const openLink = vi.spyOn(api, 'openLink').mockResolvedValue(undefined);
    await openExternal(ivao);
    expect(openLink).toHaveBeenCalledWith(ivao);
    expect(open).not.toHaveBeenCalled();

    openLink.mockRejectedValue(new Error('refused'));
    await openExternal(ivao);
    expect(open).toHaveBeenCalledWith(ivao, '_blank', 'noopener,noreferrer');
  });
});
