import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      output: {
        // Keep post-login lazy routes, but pack vendor/icons so Cloudflare
        // is not asked for ~70 tiny JS files in one burst (intermittent 502).
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('/react-dom/') ||
            id.includes('/react/') ||
            id.includes('react-router') ||
            id.includes('/scheduler/')
          ) {
            return 'react';
          }
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('@logto')) return 'logto';
          if (id.includes('@tanstack')) return 'query';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
