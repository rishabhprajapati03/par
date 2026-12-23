import { test, expect } from "@playwright/test";
import { simulate, stopped } from "./media";
test("two moving cameras and release", async ({ page }) => {
  await simulate(page);
  await page.goto("/test");
  await page.getByText("Start camera test").click();
  await expect(page.getByText(/640 × 360 · [1-9]\d* fps/)).toHaveCount(2);
  await page.getByText("Stop test").click();
  expect(await stopped(page)).toBe(true);
});
test("fallback and switching", async ({ page }) => {
  await simulate(page, true);
  await page.goto("/test");
  await page.getByText("Start camera test").click();
  await expect(page.getByText(/Single camera mode/)).toBeVisible();
  await page.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(page.getByText("rear · Live")).toBeVisible();
  await page.getByText("Stop test").click();
  expect(await stopped(page)).toBe(true);
});
test("reports frozen and muted previews and interrupted tracks", async ({
  page,
}) => {
  await simulate(page);
  await page.goto("/test");
  await page.getByText("Start camera test").click();
  await expect(page.getByText("rear · Live")).toBeVisible();
  await page
    .locator("video")
    .last()
    .evaluate((el) => (el as HTMLVideoElement).pause());
  await expect(page.getByText("rear · Frozen")).toBeVisible();
  await page
    .locator("video")
    .first()
    .evaluate((el) => {
      const t = (
        (el as HTMLVideoElement).srcObject as MediaStream
      ).getVideoTracks()[0];
      Object.defineProperty(t, "muted", { value: true });
    });
  await expect(page.getByText("front · Muted")).toBeVisible();
  await page
    .locator("video")
    .first()
    .evaluate((el) => {
      const t = (
        (el as HTMLVideoElement).srcObject as MediaStream
      ).getVideoTracks()[0];
      t.dispatchEvent(new Event("ended"));
    });
  await expect(page.getByText(/Camera interrupted/)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  expect(await stopped(page)).toBe(true);
});
test("one-camera preference skips the second capture and switches in both directions", async ({
  page,
}) => {
  await simulate(page);
  await page.goto("/test");
  await page.getByLabel("Start with one camera").check();
  await page.getByText("Start camera test").click();
  await expect(page.getByText("front · Live")).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        Reflect.get(window, "tracks").filter(
          (t: MediaStreamTrack) => t.kind === "video",
        ).length,
    ),
  ).toBe(1);
  for (const side of ["rear", "front"]) {
    await page.getByRole("button", { name: "Switch", exact: true }).click();
    await expect(page.getByText(side + " · Live")).toBeVisible();
    await expect(page.locator("video")).toHaveCount(1);
  }
  await page.getByText("Stop test").click();
  expect(await stopped(page)).toBe(true);
});
test("a persistent camera mute keeps the working lens and releases the muted one", async ({
  page,
}) => {
  await simulate(page);
  await page.goto("/test");
  await page.getByText("Start camera test").click();
  await expect(page.getByText("rear · Live")).toBeVisible();
  await page
    .locator("video")
    .first()
    .evaluate((el) => {
      const track = (
        (el as HTMLVideoElement).srcObject as MediaStream
      ).getVideoTracks()[0];
      Object.defineProperty(track, "muted", { value: true });
      track.dispatchEvent(new Event("mute"));
    });
  await expect(page.getByText(/Single camera mode/)).toBeVisible();
  await expect(page.getByText("rear · Live")).toBeVisible();
  await expect(page.locator("video")).toHaveCount(1);
  await page.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(page.getByText("front · Live")).toBeVisible();
  await page.getByText("Stop test").click();
  expect(await stopped(page)).toBe(true);
});
test("dual capture recovers at 360p after two resource failures", async ({
  page,
}) => {
  await simulate(page);
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const capture = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (options) => {
      if (!options?.audio && options?.video) {
        const inputs = options.video as MediaTrackConstraints;
        const height = (inputs.height as ConstrainULongRange).ideal;
        const rate = (inputs.frameRate as ConstrainDoubleRange).max;
        if (height !== 360 || rate !== 15)
          throw new DOMException("Busy", "NotReadableError");
      }
      return capture(options);
    };
  });
  await page.goto("/test");
  await page.getByText("Start camera test").click();
  await expect(page.getByText(/Targeting 360p · 15 fps/)).toBeVisible();
  for (const lens of ["front", "rear"])
    await expect(page.getByText(lens + " · Live")).toBeVisible();
  await page.getByText("Stop test").click();
  expect(await stopped(page)).toBe(true);
});
