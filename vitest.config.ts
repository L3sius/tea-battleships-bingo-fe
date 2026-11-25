import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vitest/config'

// Kept apart from vite.config.ts: the tests cover plain TypeScript, so they need
// the `@` alias but none of the Vue or devtools plugins.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/__tests__/*.spec.ts'],
  },
})
