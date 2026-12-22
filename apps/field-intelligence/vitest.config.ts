import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
  resolve: {
    alias: {
      'react-native': path.resolve(__dirname, 'tests/__mocks__/react-native.ts'),
    },
  },
});
