import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@pixiv/three-vrm') || id.includes('/three/')) {
            return 'vendor-3d';
          }
          if (id.includes('node_modules/vue')) {
            return 'vendor-vue';
          }
          if (id.includes('node_modules/')) {
            return 'vendor-misc';
          }
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
      '/_AMapService': 'http://localhost:3001',
    },
  },
});
