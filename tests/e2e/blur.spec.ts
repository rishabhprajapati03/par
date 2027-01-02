import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// A camera that shows a person in front of trees.
const portrait = (page: Page) =>
  page.addInitScript(() => {
    const { mediaDevices } = navigator;
    const open = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = async (options) => {
      const stream = options?.audio
        ? await open({ audio: true })
        : new MediaStream();
      if (options?.video) {
        const image = new Image();
        image.src = "/portrait.jpg";
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 480;
        const draw = canvas.getContext("2d")!;
        const { width, height } = image;
        const side = Math.min(width, height);
        const paint = () =>
          draw.drawImage(image, 0, height - side, side, side, 0, 0, 480, 480);
        paint();
        setInterval(paint, 40);
        stream.addTrack(canvas.captureStream(25).getVideoTracks()[0]);
      }
      return stream;
    };
  });
// How much detail the top left corner has, where there are only trees.
const detail = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((video) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const draw = canvas.getContext("2d")!;
      draw.drawImage(video as HTMLVideoElement, 0, 0, 480, 480);
      const { data } = draw.getImageData(0, 0, 120, 120);
      let sum = 0;
      for (let i = 4; i < data.length; i += 4)
        if ((i / 4) % 120) sum += Math.abs(data[i] - data[i - 4]);
      return sum / (120 * 120);
    });

test("blurs the background for everyone, also after a refresh", async ({
  page,
  browser,
}) => {
  const outside: string[] = [];
  page.context().on("request", (r) => {
    if (!/^(blob|data):|127\.0\.0\.1|localhost/.test(r.url()))
      outside.push(r.url());
  });
  await portrait(page);
  await page.goto("/call#create");
  const picture = ".lens video";
  await expect.poll(() => detail(page, picture)).toBeGreaterThan(2);
  const before = await detail(page, picture);
  await page.getByText("Blur background").click();
  await expect(page.getByText("Turn off blur")).toBeVisible();
  await expect
    .poll(() => detail(page, picture), { timeout: 20000 })
    .toBeLessThan(before / 2);

  await page.getByPlaceholder("Your name").fill("Host");
  await page.getByText("Start call").click();
  const link = await page.getByLabel("Call link").inputValue();
  const guest = await browser.newPage();
  await portrait(guest);
  await guest.goto(link);
  await guest.getByPlaceholder("Your name").fill("Guest");
  await guest.getByText("Ask to join").click();
  await page.getByText("Let in").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  const received = ".stage > .feeds video";
  const blurred = async () => {
    await expect
      .poll(() =>
        guest
          .locator(received)
          .first()
          .evaluate((v) => (v as HTMLVideoElement).currentTime),
      )
      .toBeGreaterThan(1);
    expect(await detail(guest, received)).toBeLessThan(before / 2);
  };
  await blurred();
  await page.reload();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await blurred();
  // The files for it come from this site, and nothing is sent elsewhere.
  expect(outside).toEqual([]);

  await page.getByText("More", { exact: true }).click();
  await page.getByText("Turn off blur").click();
  await expect
    .poll(() => detail(guest, received))
    .toBeGreaterThan(before * 0.6);
  await guest.close();
});

test("keeps the camera off when a blur that was chosen earlier cannot load", async ({
  page,
}) => {
  await portrait(page);
  // The worker asks for it, so the page's own routes would not see it.
  await page.context().route("**/*.tflite", (route) => route.abort());
  await page.addInitScript(() =>
    localStorage.setItem("gossip-me", JSON.stringify({ blur: true })),
  );
  await page.goto("/call#create");
  await expect(page.getByText(/so your camera is off/)).toBeVisible({
    timeout: 20000,
  });
  await expect(page.locator("video")).toHaveCount(0);
});
