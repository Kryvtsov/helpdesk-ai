import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";

const serverDir = path.join(import.meta.dirname, "server");
const envFile = path.join(serverDir, ".env.test");
if (!existsSync(envFile)) {
  throw new Error("server/.env.test is missing. Create it with: cp server/.env.test.example server/.env.test");
}

// Passed to the test server explicitly, so these values win over server/.env and the shell.
const testEnv = parseEnv(readFileSync(envFile, "utf8")) as Record<string, string>;

function required(name: string): string {
  const value = testEnv[name];
  if (!value) throw new Error(`${name} must be set in server/.env.test.`);
  return value;
}

required("DATABASE_URL"); // otherwise the server would fall back to the one in server/.env
const clientUrl = required("CLIENT_ORIGIN");
const serverUrl = `http://localhost:${required("PORT")}`;

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/test-results",
  // All tests share one database, so run them one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/playwright-report" }]],
  use: {
    baseURL: clientUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    // Saves signed-in sessions for the other tests; see e2e/support/sessions.ts.
    { name: "setup", testMatch: /.*\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
  // Never reuse running servers: they might be connected to another database.
  webServer: [
    {
      name: "server",
      // The database is prepared here because web servers start before globalSetup.
      command: "bun src/scripts/prepare-test-db.ts && bun src/index.ts",
      cwd: serverDir,
      // Not "test": Better Auth turns off its origin and CSRF checks when NODE_ENV is "test".
      env: { ...testEnv, NODE_ENV: "development" },
      url: `${serverUrl}/api/health`,
      reuseExistingServer: false,
    },
    {
      name: "client",
      command: `bun run dev --port ${new URL(clientUrl).port} --strictPort`,
      cwd: path.join(import.meta.dirname, "client"),
      env: { API_PROXY_TARGET: serverUrl },
      url: clientUrl,
      reuseExistingServer: false,
    },
  ],
});
