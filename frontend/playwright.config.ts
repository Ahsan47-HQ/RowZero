import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  timeout: 60000,
  workers: 1,
  reporter: 'list',
  use: {
    channel: process.env.PW_CHANNEL || 'chrome',
    baseURL: 'http://127.0.0.1:5188',
    timezoneId: 'Asia/Kolkata',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5188 --strictPort',
    url: 'http://127.0.0.1:5188',
    reuseExistingServer: false,
    timeout: 60000,
  },
})
