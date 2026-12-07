import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The API runs on http://localhost:3000 in development (backend/README.md). The dev server
// forwards /v1 to it, so the web app and the API share one origin, as in production: the
// refresh-token cookie stays SameSite=Strict and no CORS is needed.
const API = process.env.MEETLY_API_ORIGIN ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/v1': { target: API, changeOrigin: false } },
  },
  // The meeting chunk is mostly the LiveKit SDK (~640 kB); it loads only on meeting pages.
  build: { sourcemap: true, chunkSizeWarningLimit: 700 },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
