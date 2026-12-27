import { defineConfig, devices } from '@playwright/test';

const executablePath = process.env.CHROMIUM_PATH;
const launchOptions = {
  ...(executablePath ? { executablePath } : {}),
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
};
const iphone = {
  ...devices['iPhone 15 Plus'],
  defaultBrowserType: 'chromium' as const,
  browserName: 'chromium' as const,
};
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'hu-HU',
    timezoneId: 'Europe/Budapest',
    colorScheme: 'dark',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobil', use: { ...iphone, launchOptions }, testIgnore: /desktop/ },
    {
      name: 'asztali',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, launchOptions },
      testMatch: /desktop/,
    },
  ],
  webServer: [
    {
      command: 'node tools/local-backend.mjs',
      url: 'http://127.0.0.1:54321/__test__/mails',
      env: { GIP_TEST: '1', GIP_OTP_COOLDOWN: '0', GIP_DB: 'gip_e2e' },
      reuseExistingServer: false,
    },
    { command: 'node tools/static-server.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
  ],
});
