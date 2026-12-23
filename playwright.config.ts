import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  testIgnore:
    process.env.PARALLAX_WS === "1" ? "**/manual.spec.ts" : "**/call.spec.ts",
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
