import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Resolve JSX, hooks and the renderer from the same workspace installation.
const renderer = createRequire(require.resolve('@testing-library/react'));
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.tsx'],
    globals: true,
    css: false,
  },
  resolve: {

    alias: {
      react: path.dirname(renderer.resolve('react/package.json')),
      'react-dom': path.dirname(renderer.resolve('react-dom/package.json')),
      '@': path.resolve(__dirname, './src'),
      '@test': path.resolve(__dirname, './test'),
    },
  },
});
