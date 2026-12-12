import { defineConfig } from '@playwright/test';

// Native Electron coverage is intentionally isolated from the browser bridge suite.
// The first native spec is added with the packaged-process harness in Phase C.
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.electron.e2e.spec.ts',
  passWithNoTests: true,
  timeout: 30_000,
});
