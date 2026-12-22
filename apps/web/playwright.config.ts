import { defineConfig, devices } from '@playwright/test'

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import './tests/dev-env'

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests/e2e',
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* A page can take longer than the default 5 seconds to start on a busy
   * machine or CI runner. A wrong result still fails, only later. */
  expect: { timeout: 60_000 },
  /* Retry on CI; one local retry absorbs dev-server cold-compile flake. */
  retries: process.env.CI ? 2 : 1,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [['html', { open: 'never' }]],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    // baseURL: 'http://localhost:3000',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/api/class-testoptions */
    trace: 'on-first-retry',

    /* Per-run launch fingerprint: verify.sh sweeps orphan browsers by this
       exact string after the gate; chromium ignores the unknown switch, so
       it is inert plumbing. Absent on plain dev runs (no env) — those
       launches carry no fingerprint. */
    launchOptions: {
      args: process.env.LUNAS_GATE_RUN_ID
        ? [`--lunas-gate-run=${process.env.LUNAS_GATE_RUN_ID}`]
        : [],
    },
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], channel: 'chromium' },
    },
    {
      name: 'chromium-mobile',
      use: { ...devices['Pixel 7'], channel: 'chromium' },
    },
  ],
  webServer: {
    // The static lane serves the export with the repo's dependency-free
    // server (Range support + pretty URLs); it requires a completed build.
    command: 'node scripts/static-server.mjs out 3003',
    reuseExistingServer: true,
    url: 'http://localhost:3003',
  },
})
