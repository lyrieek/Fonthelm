import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    watch: {
      ignored: ['**/data/**'],
    },
  },
  build: {
    outDir: 'dist/client',
    target: 'esnext',
  },
  optimizeDeps: {
    exclude: ['harfbuzzjs'],
  },
});
