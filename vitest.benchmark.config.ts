import path from 'path';

import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Matches electron-vite's main-process `?asset` import behavior by exporting the absolute file
 * path.
 */
function electronViteAssetPlugin(): Plugin {
  return {
    name: 'electron-vite-asset-path',
    enforce: 'pre',
    load(id) {
      const queryIndex = id.indexOf('?');
      if (queryIndex === -1) return null;

      const filePath = id.slice(0, queryIndex);
      const queryParams = new URLSearchParams(id.slice(queryIndex + 1));
      if (!queryParams.has('asset')) return null;

      return `export default ${JSON.stringify(filePath)};`;
    }
  };
}

export default defineConfig({
  plugins: [electronViteAssetPlugin()],
  test: {
    globals: false,
    environment: 'node',
    include: ['test/benchmarks/**/*.benchmark.ts'],
    setupFiles: ['./test/benchmarks/setup.ts'],
    testTimeout: 0,
    hookTimeout: 120_000,
    teardownTimeout: 60_000
  },
  resolve: {
    alias: {
      '@renderer': path.resolve(import.meta.dirname, './src/renderer/src'),
      '@common': path.resolve(import.meta.dirname, './src/common'),
      '@main': path.resolve(import.meta.dirname, './src/main'),
      '@db': path.resolve(import.meta.dirname, './src/main/db'),
      '@preload': path.resolve(import.meta.dirname, './src/preload'),
      '@types': path.resolve(import.meta.dirname, './src/types')
    }
  }
});
