import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => ({
  plugins: [react()],
  base: './',
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          openlayers: ['ol'],
          vendor: ['react', 'react-dom'],
        },
      },
    },
  },
  server: command === 'serve' && mode === 'qa' ? {
    proxy: {
      '^/__qa/active$': {
        target: 'http://127.0.0.1:8082',
        changeOrigin: true,
        proxyTimeout: 3000,
        timeout: 3000,
        rewrite: () => '/api/v1/layers/equipment-safety-zones/active',
        bypass: (request) => request.method === 'GET' ? undefined : false,
      },
    },
  } : undefined,
}));
