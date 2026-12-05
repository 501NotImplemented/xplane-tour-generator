import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The author's personal features are off in tests, as in public builds.
  define: { __XTOUR_PERSONAL__: 'false' },
  test: {
    include: ['{packages,apps}/*/src/**/__tests__/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
