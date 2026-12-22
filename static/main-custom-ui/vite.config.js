import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Forge serves the app from a path it chooses, so asset links must be relative.
  base: './',
  build: {
    // manifest.yml points at this folder.
    outDir: 'build',
    emptyOutDir: true,
  },
});
