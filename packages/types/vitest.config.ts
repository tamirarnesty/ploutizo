import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    pool: 'vmForks',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
});
