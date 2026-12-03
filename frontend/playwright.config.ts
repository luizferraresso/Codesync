import { defineConfig } from '@playwright/test';
const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {},
    screenshot: 'only-on-failure',
  },
  // Os specs rodam nos dois temas: o projeto "escuro" emula prefers-color-scheme: dark (sem escolha salva, o site segue o sistema).
  // O theme.spec.ts já cobre os dois temas sozinho e roda uma vez.
  projects: [
    { name: 'claro', use: { colorScheme: 'light' } },
    { name: 'escuro', use: { colorScheme: 'dark' }, testIgnore: /theme\.spec\.ts$/ },
  ],
  webServer: {
    command: `node node_modules/vite/bin/vite.js preview --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
