// The UI is built into static files that the local server serves. During
// development, `npm run dev:web` serves it with hot reload and forwards API
// calls to a server started with `npm run dev`.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const DevelopmentServerUrl = 'http://127.0.0.1:47615';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  // MapLibre starts its worker as a module worker (see map/AirportMap.tsx).
  worker: { format: 'es' },
  server: {
    proxy: { '/api': { target: DevelopmentServerUrl, changeOrigin: true } },
  },
});
