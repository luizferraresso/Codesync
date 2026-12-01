import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e-live', workers: 1, fullyParallel: false, timeout: 30000, reporter: 'list',
  use: { baseURL: process.env.AUDIT_E2E_BASE_URL || 'http://127.0.0.1:3004', viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure', launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {} },
});
