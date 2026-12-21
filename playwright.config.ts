import { defineConfig, devices } from '@playwright/test'

/**
 * Parcours de bout en bout (M7).
 *
 * Sur Windows, le navigateur système Microsoft Edge est utilisé par défaut pour
 * éviter un téléchargement de Chromium (`npx playwright install chromium` reste
 * nécessaire sur les autres plateformes).
 */
const channel = process.platform === 'win32' ? { channel: 'msedge' as const } : {}

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...channel },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
