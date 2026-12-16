import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5188,
    strictPort: true,
  },
  preview: {
    port: 4188,
    strictPort: true,
  },
});
