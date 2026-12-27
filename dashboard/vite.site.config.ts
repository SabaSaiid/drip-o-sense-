// The public website's landing page, built into the Serverpod server. The ward demo at /app/ comes from apps/dashboard.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  root: 'site',
  publicDir: '../public',
  build: { outDir: '../../site/dripsense_server/web/app', emptyOutDir: true },
});
