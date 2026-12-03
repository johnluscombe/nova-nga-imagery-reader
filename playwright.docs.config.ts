import { defineConfig } from "@playwright/test";

/** Documentation captures run separately from the regression suite. */
export default defineConfig({
    testDir: "scripts/readme",
    testMatch: "capture.spec.ts",
    timeout: 180_000,
    workers: 1,
    reporter: "list",
    outputDir: "test-results/readme"
});
