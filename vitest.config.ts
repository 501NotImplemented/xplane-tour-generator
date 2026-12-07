import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The author's personal features are off in tests, as in public builds.
  define: { __XTOUR_PERSONAL__: 'false' },
  test: {
    include: ['{packages,apps}/*/src/**/__tests__/**/*.test.{ts,tsx}'],
    environment: 'node',
    // The first test of a heavy file (a server, a database copy) can take
    // several seconds while every file runs at once on a busy machine; 5 s
    // failed now and then under load, a test that hangs still fails.
    testTimeout: 20_000,
  },
});
