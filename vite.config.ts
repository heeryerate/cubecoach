import { defineConfig } from 'vitest/config';

// See build.modulePreload.
const manualChunks = (id: string) => (id.includes('vite/preload-helper') ? 'preload-helper' : undefined);

export default defineConfig({
  // Relative asset paths, so the build works under hobbyplate.com/cubecoach/.
  base: './',
  build: {
    // The cubing.js worker cannot run page code, yet it imports Vite's preload helper. Left alone, Rollup puts
    // that helper in the page's entry chunk, the worker loads the page code and no scramble ever arrives.
    // So the helper gets its own chunk, and preloading (which needs `document`) is off.
    modulePreload: false,
    chunkSizeWarningLimit: 700, // cubing.js's solver, loaded only by the worker
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
  worker: { format: 'es', rollupOptions: { output: { manualChunks } } },
  test: { environment: 'jsdom' },
});
