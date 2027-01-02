import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  // Each project needs a server that runs in the matching mode.
  projects: [
    { name: "rooms", testIgnore: "**/manual.spec.ts" },
    {
      name: "manual",
      testIgnore: [
        "**/call.spec.ts",
        "**/install.spec.ts",
        "**/devices.spec.ts",
        "**/host.spec.ts",
        "**/files.spec.ts",
        "**/blur.spec.ts",
      ],
    },
  ],
  workers: 1,
  timeout: 45000,
  expect: { timeout: 12000 },
  use: {
    baseURL: process.env.TEST_ORIGIN || "http://127.0.0.1:3100",
    launchOptions: {
      executablePath: process.env.CHROME,
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
});
