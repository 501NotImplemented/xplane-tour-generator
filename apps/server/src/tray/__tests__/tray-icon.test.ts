import { describe, expect, it, vi } from 'vitest';
import { HelperProcessTrayIcon } from '../tray-icon';

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const events = { onOpen: vi.fn(), onRecordingToggled: vi.fn(), onQuit: vi.fn() };

describe('HelperProcessTrayIcon', () => {
  it('sends nothing once stopped: quitting ends the flight, which updates the tray', () => {
    // Node reading a script from stdin stands in for the helper.
    const tray = new HelperProcessTrayIcon(process.execPath, events, logger as never);
    tray.stop();
    expect(() => tray.setRecording(false)).not.toThrow();
    expect(() => tray.focusWindow('X-Plane Tour Generator')).not.toThrow();
  });
});
