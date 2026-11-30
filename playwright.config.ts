import { defineConfig } from '@playwright/test'
const port = Number(process.env.PLAYWRIGHT_PORT ?? 4173)
const url = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: url,
    launchOptions: process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {},
  },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --strictPort --port ${port}`,
    url,
    reuseExistingServer: false,
  },
})
