// The UI is built into static files that the local server serves. During
// development, `npm run dev:web` serves it with hot reload and forwards API
// calls to a server started with `npm run dev`.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const DevelopmentServerUrl = 'http://127.0.0.1:47615';

export default defineConfig({
  plugins: [react()],
  // The author's personal features (src/personal.ts); off in every public build.
  define: { __XTOUR_PERSONAL__: JSON.stringify(process.env.XTOUR_PERSONAL === '1') },
  // The map chunk is MapLibre (about 1.1 MB, loaded lazily from disk, never
  // over the internet): warn only when a chunk grows past that.
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  // MapLibre starts its worker as a module worker (see map/AirportMap.tsx).
  worker: { format: 'es' },
  server: {
    proxy: { '/api': { target: DevelopmentServerUrl, changeOrigin: true } },
  },
});
