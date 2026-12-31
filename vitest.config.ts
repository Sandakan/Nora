import path from 'path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      reportsDirectory: './coverage',
      exclude: [
        'node_modules/**',
        'out/**',
        'dist/**',
        'build/**',
        'coverage/**',
        '**/*.d.ts',
        '**/*.config.*',
        '**/mockData/**',
        'test/**'
      ]
    }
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
