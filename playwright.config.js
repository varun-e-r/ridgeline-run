import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: true,
  workers: 2, // each test draws a full 3D world
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}/`, viewport: { width: 1000, height: 620 } },
  projects: [
    { name: 'chrome', use: { channel: 'chrome', launchOptions: { args: ['--use-angle=metal'] } } },
    { name: 'safari-engine', use: { browserName: 'webkit' } },
  ],
  // tests run against the finished build, exactly as it is published
  webServer: { command: `npm run build && npm run preview -- --port ${PORT} --strictPort`, port: PORT },
});
