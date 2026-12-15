import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    // Tests du domaine dans `tests/unit/` (propriété HACHIM), tests de
    // composants ou de mock colocés à côté de leur source dans `src/`.
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    reporters: 'default',
  },
})
