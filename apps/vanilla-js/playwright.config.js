// @ts-check

import { defineConfig, devices } from '@playwright/test';

const APP_PORT = 8091;
const STUB_PORT = Number(process.env.E2E_STUB_PORT ?? 3191);
const EXTERNAL_APP = process.env.E2E_BASE_URL;
const APP_URL = EXTERNAL_APP ?? `http://localhost:${APP_PORT}`;

export default defineConfig({
  testDir: 'test/e2e',
  testMatch: '*.spec.js',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: APP_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'Stub BFF',
      command: `node test/e2e/stub-bff.js ${STUB_PORT} ${APP_URL}`,
      url: `http://localhost:${STUB_PORT}/bff/health`,
      reuseExistingServer: false,
    },
    ...(EXTERNAL_APP ? [] : [{
      name: 'App',
      command: 'node dev-server.js',
      url: APP_URL,
      env: { PORT: String(APP_PORT), TODO_BFF_URL: `http://localhost:${STUB_PORT}` },
      reuseExistingServer: false,
    }]),
  ],
});

export { STUB_PORT };
