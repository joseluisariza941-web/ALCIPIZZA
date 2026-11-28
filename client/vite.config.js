import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    watch: process.env.VITE_USE_POLLING ? { usePolling: true } : undefined, // volúmenes de Windows en Docker
    proxy: { '/api': process.env.VITE_API_TARGET || 'http://localhost:8080' }, // misma origen en desarrollo: cookies de sesión sin CORS
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: false,
    include: ['src/**/*.test.{js,jsx}'], // las E2E (e2e/*.spec.js) las corre Playwright
  },
});
