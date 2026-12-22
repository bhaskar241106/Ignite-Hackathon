import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  envDir: '../..',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/bhuvan-wms': {
        target: 'https://bhuvan-vec1.nrsc.gov.in',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/bhuvan-wms/, '/bhuvan/gwc/service/wms'),
      },
    },
  },
  preview: {
    proxy: {
      '/bhuvan-wms': {
        target: 'https://bhuvan-vec1.nrsc.gov.in',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/bhuvan-wms/, '/bhuvan/gwc/service/wms'),
      },
    },
  },
  test: {
    environment: 'jsdom',
  },
});
