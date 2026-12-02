import { defineConfig } from "@playwright/test";

export default defineConfig({
    projects: [
        {
            name: "plugin-e2e",
            testDir: "./tests/e2e",
            testMatch: "**/*.spec.ts",
            use: { trace: "retain-on-failure" }
        }
    ],
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    timeout: 60_000,
    reporter: "list"
});
